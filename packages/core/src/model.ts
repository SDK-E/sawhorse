import { z } from "zod";
import { tool, wrong, type Action } from "./action.ts";
import { SawhorseError } from "./error.ts";
import { historyOf, type Version } from "./history.ts";
import { fieldsOf, filesIn, wordsOf, type Field } from "./field.ts";
import type { Happening } from "./happens.ts";
import type { Index } from "./indexes.ts";
import { conditionOf, quoted, tableOf, type Rule, type Rules } from "./rule.ts";
import { sql } from "./save.ts";
import type { Apart } from "./apart.ts";
import type { Described } from "./shape.ts";
import { ALONG, MANY, upToLimit, USUAL, wanted, warnOfMany } from "./more.ts";
import { groupsText, MOST_GROUPS, type Group, type GroupBy, type GroupOptions } from "./groups.ts";
import { timesOf } from "./moment.ts";
import { orderText, Question, whereText, type Asked, type Sure } from "./where.ts";
import {
  clean,
  namesText,
  rowText,
  someText,
  type Joined,
  type WhereOf,
  type With,
  upTo,
  titleOf,
} from "./with.ts";

export interface ModelOptions<F extends z.ZodRawShape> {
  /** One thing, not many: `repair`. */
  name: string;
  /** What it is, for people. Left out: made from the name. */
  title?: string;
  /** For agents: what such a record means. */
  description?: string;
  fields: F;
  /** Who sees a record: one of these is enough, and those in a list of their own count together. Left out: only its owner. Who may write sees it too. */
  read?: Rule | Rules;
  /** With the add-on search: true for all its texts, or the fields that count. The first is what a record is called. */
  search?: boolean | readonly (keyof F & string)[];
  /** Who may make, change and remove one. Left out: only its owner. */
  write?: Rule | Rules;
  /** Strangers write it, and an agent that read it asks before anything leaves. Left out: so when anybody can make one and others read it. */
  untrusted?: boolean;
  /** What there can be only once: `["code", ["game", "nick"]]`. */
  unique?: readonly (keyof F | "owner" | readonly (keyof F | "owner")[])[];
  /** What it is often looked up by, so that a large table answers fast: `[["place", "-issued"], ["email"]]`. What is the same comes first, then the field of `order` with its minus. */
  index?: readonly (readonly IndexBy<keyof F & string>[])[];
  /** What never happens at the same time: `{ of: ["starts", "ends"], for: "room", where: { cancelled: false } }`. One may begin when the other ends. */
  noOverlap?: Apart<keyof F & string>;
  /** Written once: PostgreSQL lets nobody change or remove one, not even the project. What moves on later stands in another model. */
  forGood?: boolean;
  /** With the add-on record-keys: its records have keys, for what calls by itself, such as a sensor or a till. An action with `by: sensor` takes them. True: whoever may change a record looks after its keys. Or name who does: `"role:keeper"`. */
  keys?: true | Rule | Rules;
  /** False: nobody can see who changed what, or take it back. For what is measured or logged by the thousand, where the history is larger than the records. Never for money, contracts or rights. */
  history?: false;
  /**
   * What becomes of what is stored, once in each database: a field, and what fills it in the words of PostgreSQL, from the record as it was.
   * `{ title: "name" }` is a new name, `{ price: "price::numeric" }` another kind, `{ phone: null }` goes for good.
   */
  changes?: Readonly<Record<string, string | null>>;
}

type IndexBy<K extends string> = K | "owner" | "created" | `-${K | "owner" | "created"}`;

/** What the database adds to every record. */
interface Added {
  readonly id: string;
  /** Who made it. */
  readonly owner: string;
  readonly created: string;
}
/** A record as it is read. The same in an action, in an answer and on a page: plain JSON. */
export type RecordOf<F extends z.ZodRawShape> = z.output<z.ZodObject<F>> & Added;
type Given<F extends z.ZodRawShape> = z.input<z.ZodObject<F>> & { owner?: string };
type Changes<F extends z.ZodRawShape> = { [K in keyof Given<F>]?: Given<F>[K] | null };

export interface ListOptions<R, W = object, J = With> {
  where?: W;
  /** What comes along: `{ bed: true }` for what a link leads to, `{ plants: plant }` for the records that lead here. */
  with?: J;
  /** A field, or a field with a minus in front for the other way round. Of what a link leads to: `"bed.name"`. Left out: the newest first. */
  order?: By<R> | `-${By<R>}`;
  /** True: each record has `names` too, what people call it and all it leads to: `{ id: "Basil", bed: "North" }`. For tables. */
  names?: boolean;
  /** Left out: 100, and an error while you build when there are more, a line in the log once it is live. `Infinity` gives all there are. */
  limit?: number;
  skip?: number;
}

/** As a list, and only those after this id. */
type Asks = ListOptions<any, any, any> & { after?: string };

type By<R> = (keyof R & string) | `${keyof R & string}.${string}`;

/**
 * Something the project remembers.
 *
 * Gives each person only what the rules allow.
 */
export interface Model<F extends z.ZodRawShape = any> extends Described {
  readonly kind: "model";
  readonly title: string;
  readonly description: string;
  readonly schema: z.ZodObject<F>;
  readonly search: boolean | readonly string[];
  /** Who looks after the keys of a record. None: it has no keys. */
  readonly keys?: Rules | undefined;
  /** Some of the fields, for the input of an action. With `.partial()`, what isn't given stays away: no default takes its place. */
  pick<K extends keyof F & string>(...names: K[]): z.ZodObject<Pick<F, K>>;
  create(values: Given<F>): Promise<RecordOf<F>>;
  /** Makes it, or changes the one that is the same by `unique`. What isn't given stays as it was. */
  put(values: Given<F>): Promise<RecordOf<F>>;
  /** All of them or none, 500 at a time, and how many there were. For the lines of a file, or what was measured. */
  createMany(all: readonly Given<F>[]): Promise<number>;
  /** As `put`, for many. */
  putMany(all: readonly Given<F>[]): Promise<number>;
  /** Throws `not_found`, for one that isn't there and for one this person may not see. */
  get<const W extends With = {}>(id: string, options?: { with?: W }): Promise<Joined<F, W>>;
  list<const W extends With = {}>(
    options?: ListOptions<RecordOf<F>, WhereOf<F>, W>,
  ): Promise<Joined<F, W>[]>;
  /** The first that fits, or undefined: `bed.first({ name: "North" })`. The newest one, unless you say an order. */
  first<const W extends With = {}, const Q extends WhereOf<F> = {}>(
    where?: Q & Sure<Q>,
    options?: Omit<ListOptions<RecordOf<F>, WhereOf<F>, W>, "where" | "limit" | "skip">,
  ): Promise<Joined<F, W> | undefined>;
  /** Every one that fits, at once, for what stays a few hundred: `seat.all({ room })`. From 1,000 on it warns you: then take `each`, or a `list` with a limit. */
  all<const W extends With = {}>(
    where?: WhereOf<F>,
    options?: Omit<ListOptions<RecordOf<F>, WhereOf<F>, W>, "where" | "limit" | "skip">,
  ): Promise<Joined<F, W>[]>;
  /** All of them, one after the other, and never more than a piece in memory. Also while they change. In no order of yours. `for await (const one of plant.each({ where }))` */
  each<const W extends With = {}>(
    options?: Omit<ListOptions<RecordOf<F>, WhereOf<F>, W>, "order" | "limit" | "skip"> & {
      /** How many at once. Left out: 500. */
      at?: number;
    },
  ): AsyncGenerator<Joined<F, W>>;
  count(where?: WhereOf<F>): Promise<number>;
  /** Counts and adds up, in groups: `{ by: ["paidOn:month", "kind"], sum: "price" }`, and with `spread: "price"` the lowest, the average and the highest. As the list: only what this person may see. */
  groups<
    const B extends GroupBy<RecordOf<F>> = never,
    const S extends keyof F & string = never,
    const M extends keyof F & string = never,
  >(
    options?: GroupOptions<WhereOf<F>, B, S, M>,
  ): Promise<Group<RecordOf<F>, B, S, M>[]>;
  /** Null empties a field. With `where` it only happens while that is so, else it throws `conflict`: of many at once, one wins. */
  change(id: string, values: Changes<F>, where?: WhereOf<F>): Promise<RecordOf<F>>;
  remove(id: string): Promise<void>;
  /** All that became of it, the newest first: who changed what, and when. Only for who may change it. */
  history(id: string, options?: { limit?: number; skip?: number }): Promise<Version<RecordOf<F>>[]>;
  /** For a listener. With a field: only when that one changed. */
  created(): Happening<RecordOf<F>>;
  changed(field?: keyof F & string): Happening<RecordOf<F>>;
  removed(): Happening<RecordOf<F>>;
  /** For agents: give one only what it needs. For pages: hand on in `src/actions` those that people may use. */
  readonly tools: Readonly<
    Record<"list" | "get" | "groups" | "create" | "change" | "remove", Action>
  >;
}

const ADDED: readonly Field[] = [
  { name: "id", label: "Id", type: "text", optional: false },
  { name: "owner", label: "Owner", type: "person", optional: false },
  { name: "created", label: "Created", type: "time", optional: false },
];

/** Those of the project, by name: one that leads to another says only what it is called. */
const known = new Map<string, Asked>();
function find(name: string): Asked {
  const found = known.get(name);
  if (found) return found;
  throw new SawhorseError("invalid_input", `There is no model called ${name}.`);
}
/** What a link leads to, by its name. */
export const modelNamed = (name: string): Model => find(name) as unknown as Model;

/** Whether whoever asks fits one of these rules for a record that they see. */
export async function fits(made: Model, id: string, rules: Rules): Promise<boolean> {
  const table = tableOf(made.name);
  const text = `select 1 from ${table} where id = $1 and ${conditionOf(rules, made.fields, table)}`;
  return (await sql(text, [id])).length > 0;
}

/** One description, and there is a table, its rights, its history, its form and its list. */
export const model = <const F extends z.ZodRawShape>(options: ModelOptions<F>): Model<F> =>
  new Kept(options);

class Kept<F extends z.ZodRawShape> implements Model<F>, Asked {
  readonly kind = "model";
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly fields: readonly Field[];
  readonly read: Rules;
  readonly write: Rules;
  readonly unique: readonly (readonly string[])[];
  readonly index: readonly Index[];
  readonly noOverlap: Apart | undefined;
  readonly forGood: boolean;
  readonly noHistory: boolean;
  readonly keys: Rules | undefined;
  readonly changes: Readonly<Record<string, string | null>>;
  readonly schema: z.ZodObject<F>;
  readonly search: boolean | readonly string[];
  readonly tools: Model["tools"];
  readonly #table: string;
  readonly columns: readonly Field[];

  constructor({ name, title, description = "", fields, ...options }: ModelOptions<F>) {
    this.name = name;
    this.title = title ?? wordsOf(name);
    this.description = description;
    this.search = options.search ?? false;
    this.schema = z.strictObject(fields) as unknown as z.ZodObject<F>;
    this.fields = fieldsOf(this.schema);
    this.write = listOf(options.write);
    this.keys = keysBy(options.keys, this.write);
    this.read = this.keys ? [...listOf(options.read), "key:id"] : listOf(options.read);
    this.unique = (options.unique ?? []).map((one) => [one].flat() as string[]);
    this.index = options.index ?? [];
    this.noOverlap = options.noOverlap;
    this.forGood = options.forGood ?? false;
    this.noHistory = options.history === false;
    this.changes = options.changes ?? {};
    this.columns = [...this.fields, ...ADDED];
    mustBeGood(this);
    this.#table = tableOf(name);
    const { untrusted = this.read.some(isFar) && this.write.some(isAnybody) } = options;
    this.tools = toolsOf(this as unknown as Model, untrusted);
    known.set(name, this);
  }

  pick = <K extends keyof F & string>(...names: K[]): z.ZodObject<Pick<F, K>> => {
    const whole = (name: K) => this.schema.shape[name] as unknown as z.ZodType;
    const some = (each: typeof whole) =>
      z.object(Object.fromEntries(names.map((name) => [name, each(name)])));
    // Zod's own fills in the defaults: a change of one field would put back all the others.
    const partial = (only?: Partial<Record<K, true>>) =>
      some((name) => (!only || only[name] ? bareOf(whole(name)).optional() : whole(name)));
    return Object.assign(some(whole), { partial }) as unknown as z.ZodObject<Pick<F, K>>;
  };

  create = async (values: Given<F>): Promise<RecordOf<F>> =>
    (await this.#insert([values], () => ""))[0]!;
  put = async (values: Given<F>): Promise<RecordOf<F>> =>
    (await this.#insert([values], this.#orChange))[0]!;
  createMany = (all: readonly Given<F>[]): Promise<number> => this.#many(all, () => "");
  putMany = (all: readonly Given<F>[]): Promise<number> => this.#many(all, this.#orChange);

  #orChange = (good: object, given: object): string => {
    const same = this.unique.find((one) => one.every((name) => name === "owner" || name in good));
    if (!same)
      throw new SawhorseError("not_configured", `Say in unique when a ${this.name} is the same.`);
    const rest = Object.keys(given).filter((name) => name in good && !same.includes(name));
    const news = (rest.length > 0 ? rest : same)
      .map(quoted)
      .map((one) => `${one} = excluded.${one}`);
    return `on conflict (${same.map(quoted).join(", ")}) do update set ${news.join(", ")}`;
  };

  async #many(all: readonly Given<F>[], orElse: OrElse): Promise<number> {
    for (let at = 0; at < all.length; at += PIECE)
      await this.#insert(all.slice(at, at + PIECE), orElse, at);
    return all.length;
  }

  /** Those with the same fields go to the database together. */
  async #insert(all: readonly Given<F>[], orElse: OrElse, from?: number): Promise<RecordOf<F>[]> {
    const goods = await this.#checked(all, true, { from });
    const both = goods.map((good, at) => ({ good, given: all[at]! }));
    const made: RecordOf<F>[] = [];
    const alike = Map.groupBy(both, (one) => `${columns(one.good)}; ${columns(one.given)}`);
    for (const some of alike.values()) {
      const [{ good, given }] = some as [(typeof some)[number]];
      const isEmpty = Object.keys(good).length === 0;
      const what = isEmpty
        ? "select from jsonb_array_elements($1)"
        : `(${columns(good)}) ${this.#from(good)}`;
      const text = `insert into ${this.#table} as t ${what} ${orElse(good, given)} returning to_jsonb(t) as row`;
      made.push(...(await this.#rows(text, [JSON.stringify(some.map((one) => one.good))])));
    }
    return made;
  }

  get = async <const W extends With = {}>(id: string, options: { with?: W } = {}) => {
    const question = new Question(find);
    const row = rowText(this, options.with, question, 1);
    const text = `select ${row} as row from ${this.#table} t where id = ${question.give(id, "text")}`;
    const [found] = await this.#rows<W>(text, question.values, options);
    if (!found) throw new SawhorseError("not_found", `There is no such ${this.name}.`);
    return found;
  };

  /** The question as it goes to the database, with all it looks into. */
  asks = (options: Asks = {}, along = Infinity): Question & { text: string } => {
    const { where, order = "-created", limit = USUAL, skip = 0, after } = options;
    const question = Object.assign(new Question(find), { along });
    const row =
      rowText(this, options.with, question, limit) +
      (options.names ? ` || ${namesText(this, question)}` : "");
    // Taken first and written out afterwards: otherwise PostgreSQL writes out all there are, and then takes some.
    const text = `select ${row} as row from (select t.* from ${this.#table} t
      where ${whereText(this, where, question)}${after === undefined ? "" : ` and t.id > ${question.give(after, "text")}`}${someText(this, options.with, question)}
      order by ${orderText(this, order, question)} limit ${question.give(upTo(limit), "int")} offset ${question.give(skip, "int")}) t`;
    return Object.assign(question, { text });
  };

  list = async <const W extends With = {}>(options?: ListOptions<RecordOf<F>, WhereOf<F>, W>) => {
    const { limit, skip } = options ?? {};
    // Who says where to begin knows that there are more.
    if (skip !== undefined && limit !== undefined) return this.piece<W>(options as Asks);
    const rows = await this.piece<W>({ ...options, limit: wanted(limit) } as Asks);
    return upToLimit(this.name, rows, limit);
  };

  first = async <const W extends With = {}>(where?: WhereOf<F>, options?: Asks) => {
    this.#mustBeFields("first", where);
    const { either = [] } = (where ?? {}) as { either?: readonly object[] };
    const open = [where ?? {}, ...either]
      .flatMap((one) => Object.entries(one))
      .find(([, value]) => value === undefined)?.[0];
    if (open) throw new SawhorseError("invalid_input", firstOf(this.name, open));
    const [first] = await this.piece<W>({ ...options, ...(where && { where }), limit: 1 });
    return first;
  };

  all = async <const W extends With = {}>(where?: WhereOf<F>, options?: Asks) => {
    this.#mustBeFields("all", where);
    const all = await this.piece<W>({ ...options, ...(where && { where }), limit: Infinity });
    if (all.length >= MANY) warnOfMany(this.name, all.length);
    return all;
  };

  /** Who comes from `list` writes `where` inside. */
  #mustBeFields(what: string, where: object = {}): void {
    const wrongly = ["where", "order", "with"].find(
      (name) => name in where && !this.fields.some((field) => field.name === name),
    );
    if (wrongly)
      throw new SawhorseError(
        "invalid_input",
        `${what} takes the fields first and the rest after them: ${this.name}.${what}({ owner: who }, { order: "-created" }).`,
      );
  }

  /** So many as were said, and no word about more. For a page, what comes `along` has an end. */
  piece = async <const W extends With = {}>(options: Asks, along = Infinity) => {
    const { text, values } = this.asks(options, along);
    return this.#rows<W>(text, values, options as { with?: W; names?: boolean }, along);
  };

  each = async function* (
    this: Kept<F>,
    { at = PIECE, ...options }: Asks & { at?: number } = {},
  ): AsyncGenerator<any> {
    for (let after: string | undefined = ""; after !== undefined;) {
      const rows: { id: string }[] = await this.piece({
        ...options,
        after,
        order: "id",
        limit: at,
      });
      yield* rows;
      after = rows.length < at ? undefined : rows.at(-1)?.id;
    }
  };

  count = async (where?: WhereOf<F>): Promise<number> => {
    const question = new Question(find);
    const text = `select count(*)::int as n from ${this.#table} t where ${whereText(this, where, question)}`;
    return (await asked<{ n: number }>(this.name, text, question.values))[0]!.n;
  };

  asksGroups = (options: object = {}): Question & { text: string } => {
    const question = new Question(find);
    const text = groupsText(this, options, question, (link) => titleOf(find(link)));
    return Object.assign(question, { text });
  };

  groups = async (options?: object): Promise<any> => {
    const { text, values } = this.asksGroups(options);
    const rows = await asked<object>(this.name, text, values);
    if (rows.length > MOST_GROUPS)
      throw new SawhorseError("invalid_input", `These are more than ${MOST_GROUPS} groups.`);
    return rows.map((row) =>
      Object.fromEntries(Object.entries(row).filter(([, value]) => value !== null)),
    );
  };

  change = async (id: string, values: Changes<F>, where?: WhereOf<F>): Promise<RecordOf<F>> => {
    const [good = {}] = await this.#checked([values], false, { id });
    if (Object.keys(good).length === 0) return this.get(id);
    const question = new Question(find);
    question.values.push(JSON.stringify([good]), id);
    const text = `update ${this.#table} t set (${columns(good)}) = (${this.#from(good)})
      where id = $2 and ${whereText(this, where, question)} returning to_jsonb(t) as row`;
    const [changed] = await this.#rows(text, question.values);
    if (changed) return changed;
    await this.get(id);
    if (!where) throw notYours(this.name);
    throw new SawhorseError("conflict", `This ${this.name} has changed in the meantime.`);
  };

  remove = async (id: string): Promise<void> => {
    const text = `delete from ${this.#table} t where id = $1 returning to_jsonb(t) as row`;
    if ((await this.#rows(text, [id])).length > 0) return;
    await this.get(id);
    throw notYours(this.name);
  };

  history = (id: string, options?: { limit?: number; skip?: number }) =>
    historyOf(this, id, options) as Promise<Version<RecordOf<F>>[]>;

  #happens = (what: Happening["what"], field?: string): Happening => ({
    model: this.name,
    what,
    times: timesOf(this.columns),
    ...(field && { field }),
  });
  created = (): Happening => this.#happens("created");
  removed = (): Happening => this.#happens("removed");
  changed = (field?: keyof F & string): Happening => this.#happens("changed", field);

  /** The empty row says its type itself: `null::"text"` would be PostgreSQL's own type. */
  #from = (values: object): string =>
    `select ${columns(values)} from jsonb_populate_recordset((select e from ${this.#table} e where false), $1)`;

  async #rows<W extends With>(
    text: string,
    values: unknown[],
    options: { with?: W; names?: boolean } = {},
    along = Infinity,
  ) {
    const question = Object.assign(new Question(find), { along });
    return (await asked<{ row: Record<string, unknown> }>(this.name, text, values)).map(
      ({ row }) => {
        const names = options.names && { names: row["names"] };
        return { ...clean(this, row, options.with, question), ...names } as Joined<F, W>;
      },
    );
  }

  /** What is given, as its schema returns it, and nothing in it that this person may not see. */
  async #checked(
    all: readonly object[],
    whole: boolean,
    of: { id?: string; from?: number | undefined },
  ) {
    const { id = "", from } = of;
    // Of many it says which one: "reading 37: …".
    const called = (at: number) => (from === undefined ? "" : ` ${from + at + 1}`);
    const goods = all.map((values, at) => this.#read(values, whole, this.name + called(at)));
    await this.#mustSeeLinks(goods);
    await this.#mustSeeFiles(goods, id);
    return goods.map((good, at) => {
      const { owner } = all[at] as { owner?: unknown };
      return owner === undefined ? good : { ...good, owner: String(owner) };
    });
  }

  /** For a change: nothing that wasn't given. */
  #read(values: object, whole: boolean, name: string): Record<string, unknown> {
    const { owner: _, ...rest } = values as Record<string, unknown>;
    const full = Object.fromEntries(Object.entries(rest).filter(([, value]) => value !== null));
    const result = (whole ? this.schema : this.schema.partial()).safeParse(full);
    if (!result.success) throw wrong(name, result.error.issues);
    const good: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(result.data))
      if (whole || key in full) good[key] = value;
    for (const key of Object.keys(rest)) if (rest[key] === null) good[key] = null;
    return good;
  }

  /** A link to something this person may not see is a link to nothing. */
  async #mustSeeLinks(goods: readonly Record<string, unknown>[]): Promise<void> {
    for (const { name, link } of this.fields) {
      if (!link) continue;
      const ids = [...new Set(goods.flatMap((good) => good[name] ?? []))];
      if (ids.length === 0) continue;
      const text = `select id from ${tableOf(link)} where id = any ($1)`;
      if ((await sql(text, [ids])).length < ids.length)
        throw new SawhorseError("not_found", `There is no such ${link}.`);
    }
  }

  /** Whoever reads the record may have the files in its lists, so nobody puts one there that they can't open. What was there already may stay. */
  async #mustSeeFiles(goods: readonly Record<string, unknown>[], id: string): Promise<void> {
    const lists = this.fields.filter(({ link }) => !link);
    const filesOf = (row: Record<string, unknown>) =>
      lists.flatMap((one) => filesIn(one, row[one.name]));
    const files = new Set(goods.flatMap(filesOf));
    if (files.size === 0) return;
    for (const one of await sql<{ id: string }>("select id from stored_file where id = any ($1)", [
      [...files],
    ]))
      files.delete(one.id);
    if (files.size > 0 && id) for (const one of filesOf(await this.get(id))) files.delete(one);
    if (files.size > 0) throw new SawhorseError("not_found", "There is no such stored-file.");
  }
}

/** In a list an empty condition is none. Here it would bring somebody else's record. */
const firstOf = (name: string, field: string): string =>
  `${name}.first was asked without a value for "${field}", so any record would fit. Look first whether you have one.`;

/** What an insert does where there is such a record already. */
type OrElse = (good: object, given: object) => string;
/** What `each` brings at once, and `createMany` writes. */
const PIECE = 500;

const columns = (values: object): string => Object.keys(values).map(quoted).join(", ");

const listOf = (rules: Rule | Rules = "own"): Rules =>
  typeof rules === "string" ? [rules] : rules;
const keysBy = (said: ModelOptions<{}>["keys"], write: Rules): Rules | undefined =>
  said === true ? write : said && listOf(said);
type OneRule = Rules[number];
/** Seen by more than who made it and their colleagues. What counts together reaches no further than each of them. */
const isFar = (rule: OneRule): boolean =>
  typeof rule === "string" ? !/^(own$|organization$|key:)/.test(rule) : rule.every(isFar);
const isAnybody = (rule: OneRule): boolean =>
  typeof rule === "string" ? !/^(organization$|role:|key:)/.test(rule) : rule.every(isAnybody);

/** A field without its defaults: a yes or no has one of its own below the one that is given. */
function bareOf(said: z.ZodType): z.ZodType {
  if (!(said instanceof z.ZodDefault)) return said;
  const bare = said.unwrap() as z.ZodType;
  return bareOf(bare.meta({ ...bare.meta(), ...said.meta() }));
}

/** Any of its fields, and only those that are given: a default would put back what somebody chose. */
function someOf({ shape }: z.ZodObject): z.ZodObject {
  const some = Object.entries(shape).map(([name, one]) => {
    const bare = bareOf(one as z.ZodType);
    return [name, one instanceof z.ZodOptional ? bare.nullish() : bare.optional()];
  });
  return z.strictObject(Object.fromEntries(some));
}

type Tools = Model["tools"];
function readersOf(made: Model, untrusted: boolean): Pick<Tools, "list" | "get" | "groups"> {
  const { name } = made;
  const some = someOf(made.schema);
  const about = aboutOf(made);
  return {
    list: tool({
      name: `list-${name}`,
      description: about(`Finds records of "${name}", the newest first.`),
      effect: "read",
      untrusted,
      inputSchema: z.object({
        where: some.optional(),
        limit: z.int().min(1).max(100).default(20),
      }),
      execute: ({ where, limit }) => made.list({ limit, ...(where && { where: where as never }) }),
    }),
    get: tool({
      name: `get-${name}`,
      description: about(`Reads one "${name}".`),
      effect: "read",
      untrusted,
      inputSchema: z.object({ id: z.string() }),
      execute: (input) => made.get(input.id),
    }),
    groups: tool({
      name: `groups-${name}`,
      description: about(
        `Counts records of "${name}" and adds up numbers, in groups: by a field, or by "field:month" of a time (minute, hour, day, week, month, quarter, year). "spread" gives the lowest, average and highest.`,
      ),
      effect: "read",
      untrusted,
      inputSchema: z.object({
        by: z.array(z.string()).default([]),
        sum: z.array(z.string()).default([]),
        spread: z.array(z.string()).default([]),
        where: some.optional(),
      }),
      execute: (input) => made.groups(input as object),
    }),
  };
}

const aboutOf =
  ({ description }: Model) =>
  (what: string) =>
    `${what} ${description}`.trim();

function toolsOf(made: Model, untrusted: boolean): Tools {
  const { name, schema } = made;
  // What others get to see has left the house.
  const effect = made.read.some(isFar) ? undefined : "write";
  const id = z.object({ id: z.string() });
  const some = someOf(schema);
  const about = aboutOf(made);
  return {
    ...readersOf(made, untrusted),
    create: tool({
      name: `create-${name}`,
      description: about(`Makes a "${name}".`),
      effect,
      inputSchema: schema,
      execute: (values) => made.create(values),
    }),
    change: tool({
      name: `change-${name}`,
      description: about(`Changes some fields of a "${name}".`),
      effect,
      inputSchema: some.extend(id.shape),
      execute: ({ id: one, ...values }) => made.change(String(one), values),
    }),
    remove: tool({
      name: `remove-${name}`,
      description: about(`Removes a "${name}".`),
      inputSchema: id,
      execute: (input) => made.remove(input.id),
    }),
  };
}

/** What a list would look into, before it does. */
/** The same as a question that isn't asked yet, for a page: what comes along with a record has an end there. */
export const asksOf = (made: Model, options: object): Question =>
  (made as unknown as Kept<any>).asks(options, ALONG);
export const pieceOf = (made: Model, options: object): Promise<object[]> =>
  (made as unknown as Kept<any>).piece(options, ALONG);
export const asksGroupsOf = (made: Model, options: object): Question =>
  (made as unknown as Kept<any>).asksGroups(options);

/** What PostgreSQL refuses, in words a person can use. */
async function asked<R>(name: string, text: string, values: unknown[]): Promise<R[]> {
  try {
    return await sql<R>(text, values);
  } catch (error) {
    const { code } = error as { code?: string };
    if (code === "23505") throw new SawhorseError("conflict", `There is such a ${name} already.`);
    if (code === "21000")
      throw new SawhorseError("conflict", `The same ${name} is in there twice.`);
    if (code === "23P01") throw new SawhorseError("conflict", "That time is taken.");
    if (code === "SH001")
      throw new SawhorseError("conflict", "What is written for good stays as it is.");
    if (code === "23514")
      throw new SawhorseError("invalid_input", "It has to end after it begins.");
    // A record somebody may not see isn't there for them. So this is a fault in the rights themselves.
    if (code === "42501" && /^\s*select/i.test(text))
      throw new SawhorseError(
        "forbidden",
        `Nobody may read a ${name}: ${(error as Error).message}.`,
        { cause: error },
      );
    if (code === "42501") throw notYours(name);
    if (code === "25006")
      throw new SawhorseError("core.only_reads", `Reading can't change a ${name}.`);
    throw error;
  }
}

const notYours = (name: string): SawhorseError =>
  new SawhorseError("forbidden", `This person may not write this ${name}.`);

function mustBeGood({ name, fields, index = [] }: Described): void {
  const bad = (why: string) => new SawhorseError("not_configured", `The model "${name}": ${why}`);
  if (!/^[a-z][a-z0-9-]{0,50}$/.test(name))
    throw bad('a name has small letters, digits and "-", and begins with a letter.');
  for (const field of fields) {
    if (!/^[a-zA-Z][a-zA-Z0-9]{0,50}$/.test(field.name))
      throw bad(`the field "${field.name}" needs a name of letters and digits.`);
    if (ADDED.some((one) => one.name === field.name))
      throw bad(`every record has a field "${field.name}" already.`);
  }
  for (const by of index.flat()) {
    const field = [...fields, ...ADDED].find((one) => one.name === by.replace("-", ""));
    if (!field) throw bad(`there is no field "${by}" for index.`);
    // PostgreSQL looks into a list only after the rules of who may read, one record after the other.
    if (["position", "list", "other"].includes(field.type))
      throw bad(
        `an index can't look into "${by}". What many are found by is a model of its own: one record for each, with a link to this one and an index.`,
      );
  }
}
