import { isDeepStrictEqual } from "node:util";
import type { Pool } from "pg";
import { checked, type Action } from "./action.ts";
import { SawhorseError } from "./error.ts";
import { errorOf, note, type Call, type Why } from "./call.ts";
import { keepPool } from "./part.ts";
import { looking, Save, saving } from "./save.ts";

/** Thrown to stop here and go on later, from the top: what was done before is known then. */
export class Pause extends Error {
  readonly until: Date | null;
  constructor(until: Date | null = null) {
    super("waiting");
    this.until = until;
  }
}

/** Somebody else has this call now. */
export class Lost extends Error {}

/** What an action gets beside its input. */
export interface Context {
  readonly id: string;
  /** For whom. Null: the project itself. */
  readonly who: string | null;
  /** Of an action with `by`: the record whose key called. Begin with it, and not with an id from the input. */
  readonly record: { readonly id: string };
  /** Which agent asks for it in that person's name. */
  readonly agent: string | null;
  /** The call that asked for it: for a tool, this one answer of the agent. Null: nobody waits above it. */
  readonly parent: string | null;
  /** The same each time this call is tried. Give it to an outside company, so that it does it once. */
  readonly key: string;
  /** The moment it runs for. Of a job that is made up for it is the one that was missed, and not now. */
  readonly due: string;
  /** Ends when the program is asked to stop. */
  readonly signal: AbortSignal;
  /** Does it once, even when the program dies in between, and gives the same answer from then on. */
  step<T>(name: string, work: (key: string) => Promise<T> | T): Promise<T>;
  /** Another action, once, as a call of its own. */
  call<O, G>(action: Action<any, O, G>, input: G, key?: string): Promise<O>;
  /** Several at the same time. One that fails is an error in its place. */
  calls(list: readonly Asked[]): Promise<unknown[]>;
  /** Reads with sql(…) and lets go of the database again, so that steps may follow. What it writes is taken back. */
  read<T>(work: () => Promise<T>): Promise<T>;
  /** Hours or months, without a program that waits. */
  sleep(name: string, milliseconds: number): Promise<void>;
  /** Waits for a yes or no: from whoever asked, or from somebody with this role. */
  approval(name: string, show?: unknown, role?: string): Promise<boolean>;
  /** Told at once to whoever looks at this call. Not kept. */
  tell(news: unknown): void;
}

/** One of several calls. */
export interface Asked {
  action: Action;
  input: unknown;
  key: string;
  /** A person is asked before it runs, whatever the action says. */
  ask?: Why | undefined;
}

/** What a call is run with. */
export interface Around {
  pool: Pool;
  signal: AbortSignal;
  longest?: number | undefined;
  tell: (id: string, news: unknown) => void;
  say: (error: unknown, call: Call) => string;
}

/** One call while it runs. */
export class Running implements Context {
  readonly id: string;
  readonly who: string | null;
  readonly agent: string | null;
  readonly parent: string | null;
  readonly key: string;
  readonly due: string;
  readonly signal: AbortSignal;
  readonly #call: Call;
  /** What the calls below are done by: an agent works through what it calls. */
  readonly #through: string | undefined;
  readonly #around: Around;
  readonly #save: Save;

  constructor(call: Call, around: Around, save: Save, isAgent = false) {
    this.id = call.id;
    this.who = call.who;
    this.agent = call.agent;
    this.parent = call.parent;
    if (isAgent) this.#through = call.agent ? `${call.agent}>${call.name}` : call.name;
    this.key = call.outside;
    // A job is put down under its moment, and nobody else may call one.
    this.due = /^at (\S+Z)$/.exec(call.key)?.[1] ?? new Date(call.at).toISOString();
    this.signal = around.signal;
    this.#call = call;
    this.#around = around;
    this.#save = save;
    keepPool(this, around.pool);
  }

  get record(): { id: string } {
    const id = /^record:[^:]+:([^@]+)/.exec(this.who ?? "")?.[1];
    if (id) return { id };
    throw new SawhorseError(
      "not_configured",
      "No key of a record called this. Say by: in the action.",
    );
  }

  #mustBeClosed(what: string): void {
    if (this.#save.open)
      throw new SawhorseError(
        "core.save_is_open",
        `${what} came after something was read or saved in the same execute: with a model, sql(…) or storage. Put that into a step of its own, such as context.step("count", () => order.count()).`,
      );
  }

  /** Something of this call alone, written down under a name. */
  #own(name: string, input: unknown, status: "waiting" | "done", asks?: string): Promise<Call> {
    const { id, name: mine, who } = this.#call;
    return note(this.#around.pool, {
      name: `${mine}:${name}`,
      key: id,
      input,
      who,
      parent: id,
      status,
      asks,
    });
  }

  tell = (news: unknown): void => this.#around.tell(this.id, news);

  step = async <T>(name: string, work: (key: string) => Promise<T> | T): Promise<T> => {
    this.#mustBeClosed(`step "${name}"`);
    const { id, turn } = this.#call;
    const { pool } = this.#around;
    const go = (await pool.query("select * from sawhorse.go_outside($1, $2, $3)", [id, turn, name]))
      .rows[0];
    if (go.how === "lost") throw new Lost();
    if (go.how === "done") return go.output as T;
    if (go.how === "unsure") throw new Pause();
    const save = new Save(pool, this.#call, this.#save.whole);
    try {
      const output = await saving(save, () => work(go.outside));
      const said = JSON.stringify(output ?? null);
      const back = "select sawhorse.came_back($1, $2, $3, $4) as mine";
      if (!(await save.end(back, [id, turn, go.step_id, said]))) throw new Lost();
      return output;
    } finally {
      await save.drop();
    }
  };

  /** What each action called without a name of its own was given, since `execute` began. */
  #given = new Map<string, unknown>();

  call = async <O, G>(action: Action<any, O, G>, input: G, key?: string): Promise<O> => {
    if (key === undefined) {
      const now = JSON.parse(JSON.stringify(input ?? null));
      if (!isDeepStrictEqual(this.#given.get(action.name) ?? now, now))
        throw new SawhorseError(
          "core.call_needs_a_name",
          `"${action.name}" is called a second time in the same execute, with other input. Without a name of its own that counts as the first call, and would never happen. Name it: context.call(action, input, "second").`,
        );
      this.#given.set(action.name, now);
    }
    const [output] = await this.calls([{ action, input, key: key ?? action.name }]);
    if (output instanceof Error) throw output;
    return output as O;
  };

  calls = async (list: readonly Asked[]): Promise<unknown[]> => {
    this.#mustBeClosed("A call");
    if (this.signal.aborted) throw new Lost();
    const made: unknown[] = [];
    for (const one of list) made.push(await this.#outcome(one));
    if (made.includes(undefined)) throw new Pause();
    return made;
  };

  /** What came of it, or nothing while it is at work. What the schema refuses never begins: an agent sends what it likes. */
  #outcome = async (one: Asked): Promise<unknown> => {
    const { action, key, ask } = one;
    const input = await checked(action, one.input).catch((error: Error) => error);
    if (input instanceof Error) return input;
    const made = await note(this.#around.pool, {
      name: action.name,
      key: `${this.id}/${key}`,
      input,
      who: this.who,
      parent: this.id,
      agent: this.#through,
      asks: ask && this.who === null ? "admin" : undefined,
      ask,
    });
    if (made.status === "done") return made.output;
    if (made.status === "failed") return errorOf(made);
  };

  read = <T>(work: () => Promise<T>): Promise<T> =>
    looking(new Save(this.#around.pool, this.#call, this.#save.whole), work);

  sleep = async (name: string, milliseconds: number): Promise<void> => {
    this.#mustBeClosed(`sleep "${name}"`);
    const until = (await this.#own(name, Date.now() + milliseconds, "done")).input as number;
    if (until > Date.now()) throw new Pause(new Date(until));
  };

  approval = async (
    name: string,
    show: unknown = this.#call.input,
    role?: string,
  ): Promise<boolean> => {
    this.#mustBeClosed(`approval "${name}"`);
    // Behind a job stands nobody who could be asked.
    const asks = role ?? (this.who === null ? "admin" : undefined);
    const asked = await this.#own(name, show, "waiting", asks);
    if (asked.status === "waiting") throw new Pause();
    return (asked.output as { yes?: boolean } | null)?.yes === true;
  };
}
