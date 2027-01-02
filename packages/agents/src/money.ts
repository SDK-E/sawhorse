import { SawhorseError, type Context } from "@sdk-e/sawhorse-core";
import { poolOf } from "@sdk-e/sawhorse-core/part";
import { every, readyModels, used, type Model } from "./model.ts";

/** Makers count in dollars, so a budget does as well: `"0.50 USD"`. */
export type Dollars = `${number} USD`;
/** What may be spent on thinking. It is put aside before each thought, so many at once can't pass it together. */
export interface Budget {
  /** On one answer, with what other agents do for it. */
  answer?: Dollars | undefined;
  /** By one person in a day, and in a month. In the configuration: by all agents and persons together. */
  day?: Dollars | undefined;
  month?: Dollars | undefined;
  /** Who may allow as much again when it is used up: `"admin"`, or `true` for whoever asked. Left out: nobody, the agent stops and says why. */
  ask?: string | true | undefined;
}
/** Dollars for a million tokens. `context`: so many it can read at once. */
export type Price = "free" | { read: number; written: number; context?: number };

/** For a million tokens: read, written, read again, kept to be read again. Then how many it reads at once, and what it sees besides words. */
type Row = readonly [number, number, number, number, (number | undefined)?, string?];
const FREE: Row = [0, 0, 0, 0];

export async function rowOf(model: string): Promise<Row | undefined> {
  const own = used.prices[model];
  if (own) return own === "free" ? FREE : [own.read, own.written, own.read, own.read, own.context];
  if (model.endsWith("stand-in")) return FREE;
  const { default: all } = await import("./prices.json", { with: { type: "json" } });
  const rows = all as unknown as Record<string, Row>;
  // A model object says "anthropic.messages" where people write "anthropic".
  const name = model.replace(/^([\w-]+)\.\w+\//, "$1/");
  return rows[name] ?? rows[plainOf(name)];
}

/** Without the region it runs in and the day it came out: "bedrock/eu.x-20260102" is "bedrock/x". */
export const plainOf = (name: string): string =>
  name.replace(/\/(us|eu|global|apac|jp|au|ca)\./, "/").replace(/-20\d\d-?\d\d-?\d\d/, "");

export interface Tokens {
  read: number;
  written: number;
  /** Of what was read: what the maker had kept, and what it keeps from now on. */
  again?: number | undefined;
  kept?: number | undefined;
}
export async function costOf(
  model: string,
  { read, written, again = 0, kept = 0 }: Tokens,
): Promise<number | undefined> {
  const row = await rowOf(model);
  if (!row) return undefined;
  const [r, w, a, k] = row;
  return ((read - again - kept) * r + written * w + again * a + kept * k) / 1e6;
}

/** Without `maxTokens` a thought under a budget may be this long. */
const LONG = 16_000;
/** Less than this is no answer. */
const SHORT = 400;

interface Limit {
  what: string;
  most: number;
  until: Date;
  words: string;
}
/** One thought that may be had: how long it may be, and what to say when it is done. */
export interface Allowed {
  maxTokens?: number | undefined;
  settle: (paid: number) => Promise<void>;
}

/** Whose money it is. `own`: the agent's budget, asked at each look. `given`: what whoever called it lets it spend. */
interface Owner {
  agent: string;
  own: () => Budget | undefined;
  given: Dollars | undefined;
  context: Context;
}

/** The money for one answer of one agent. */
export class Purse {
  readonly #of: Owner;
  constructor(of: Owner) {
    this.#of = of;
  }

  /** Asked at each look: an admin may change it meanwhile. */
  get #budget(): Budget {
    const own = this.#of.own() ?? {};
    const answers = [own.answer ?? used.budget.answer, this.#of.given].filter((one) => !!one);
    const answer = answers.toSorted((a, b) => dollars(a!) - dollars(b!))[0];
    return { ...own, answer, ask: own.ask ?? used.budget.ask };
  }

  get ask(): Budget["ask"] {
    return this.#budget.ask;
  }

  /** What this answer cost until now, with all that others did for it. */
  async spent(): Promise<number> {
    const text = `with recursive tree as (select id, cost from sawhorse.call where id = $1
      union all select k.id, k.cost from sawhorse.call k join tree t on k.parent = t.id)
      select sum(cost)::float as cost from tree`;
    const { rows } = await poolOf(this.#of.context).query(text, [this.#of.context.id]);
    return rows[0].cost;
  }

  /** What each of so many helpers may spend at most. */
  share = async (helpers: number): Promise<Dollars | undefined> => {
    const { answer } = this.#budget;
    if (!answer) return undefined;
    const left = Math.max(0, dollars(answer) - (await this.spent()));
    return `${Number((left / helpers).toFixed(6))} USD`;
  };

  /** Puts aside what the next thought costs at most. A text when there isn't enough. `times`: how often a person said that it may be as much again. */
  async allow(
    question: { model?: Model | undefined; maxTokens?: number | undefined },
    reads: number,
    times: number,
  ): Promise<Allowed | string> {
    const limits = this.#limits(times);
    const { answer } = this.#budget;
    if (limits.length === 0 && !answer)
      return { maxTokens: question.maxTokens, settle: (paid) => this.#settle([], 0, paid) };
    const [read, written] = await dearest(question.model);
    const before = (reads * read) / 1e6;
    let most = question.maxTokens ?? LONG;
    if (answer && written > 0) {
      const left = dollars(answer) * (times + 1) - (await this.spent()) - before;
      most = Math.min(most, Math.floor((left * 1e6) / written));
      if (most < SHORT) return `This answer would cost more than ${answer}.`;
    }
    let over: Limit | undefined;
    for (const maxTokens of [most, Math.min(most, 4 * SHORT)]) {
      const aside = before + (maxTokens * written) / 1e6;
      over = await this.#putAside(limits, aside);
      if (!over) return { maxTokens, settle: (paid) => this.#settle(limits, aside, paid) };
    }
    return over!.words;
  }

  #limits(times: number): Limit[] {
    const who = this.#of.context.who ?? "project";
    const now = new Date();
    const [year, month, day] = [now.getFullYear(), now.getMonth(), now.getDate()];
    const untils = { day: new Date(year, month, day + 1), month: new Date(year, month + 1, 1) };
    const places = [
      {
        what: `${this.#of.agent}/${who}`,
        whose: `${this.#of.agent} for one person`,
        of: this.#budget,
      },
      { what: "", whose: "All agents together", of: used.budget },
    ];
    return (["day", "month"] as const).flatMap((span) =>
      places.flatMap(({ what, whose, of }) => {
        const most = of[span];
        if (!most) return [];
        const until = untils[span];
        const words = `${whose} may cost ${most} a ${span}, and that is used up.`;
        const name = `${what}/${span}/${until.getTime()}`;
        return [{ what: name, most: dollars(most) * (times + 1), until, words }];
      }),
    );
  }

  async #putAside(limits: Limit[], amount: number): Promise<Limit | undefined> {
    if (limits.length === 0) return undefined;
    const { rows } = await poolOf(this.#of.context).query(
      "select sawhorse.put_aside($1, $2, $3, $4) as over",
      [limits.map((l) => l.what), limits.map((l) => l.most), amount, limits.map((l) => l.until)],
    );
    return rows[0].over === null ? undefined : limits[rows[0].over - 1];
  }

  async #settle(limits: Limit[], aside: number, paid: number): Promise<void> {
    if (limits.length === 0 && paid === 0) return;
    await poolOf(this.#of.context).query("select sawhorse.settle_up($1, $2, $3, $4)", [
      this.#of.context.id,
      limits.map(({ what }) => what),
      aside,
      paid,
    ]);
  }
}

export const dollars = (text: Dollars): number => {
  const amount = /^([\d.]+) USD$/.exec(text)?.[1];
  if (amount !== undefined) return Number(amount);
  throw new SawhorseError("not_configured", `"${text}" is no budget. Write it so: "0.50 USD".`);
};

/** The price of the dearest that may be asked: which one answers isn't known before. */
async function dearest(model?: Model): Promise<[read: number, written: number]> {
  const names = readyModels(model).map(({ name }) => name);
  const rows = await Promise.all(names.map(rowOf));
  const at = rows.findIndex((row) => !row);
  if (at >= 0) throw new SawhorseError("not_configured", unknownPrice(names[at]!));
  return ([0, 1] as const).map((n) => Math.max(...rows.map((row) => row![n]!))) as [number, number];
}
const unknownPrice = (name: string): string =>
  `What ${name} costs is not known, so no budget can hold. Put prices: { "${name}": { read: 3, written: 15 } } in the configuration, in dollars for a million tokens, or "free".`;

/** What to write so that the budgets of these agents can hold, for each model whose price nobody knows. */
export async function missingPrices(
  agents: readonly { model?: Model; budget?: unknown }[],
): Promise<string[]> {
  const isForAll = Object.keys(used.budget).length > 0;
  const held = agents.filter(({ budget }) => budget ?? isForAll);
  const names = [...new Set(held.flatMap(({ model }) => every(model)))];
  const rows = await Promise.all(names.map(rowOf));
  return names.filter((_, at) => !rows[at]).map(unknownPrice);
}
