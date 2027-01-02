import { timesOf, withMoments } from "./moment.ts";
import { upToLimit, USUAL, wanted } from "./more.ts";
import type { z } from "zod";
import { SawhorseError } from "./error.ts";
import type { Link } from "./field.ts";
import type { ListOptions, Model, RecordOf } from "./model.ts";
import { tableOf, text } from "./rule.ts";
import { orderText, whereText, type Asked, type Question, type Where } from "./where.ts";

/** What comes along: `true` for what a link of this record leads to, a model for its records that lead here. */
export type With = Readonly<Record<string, true | Model | Look>>;
/** The same, and more about it. */
export interface Look extends Omit<ListOptions<any, any, With>, "skip"> {
  /** Whose records lead here. Left out: the link of this name is followed. */
  of?: Model;
  /** By which of its links, when it has several that lead here. */
  by?: string;
  /** Only how many. */
  count?: true;
  /** Only records that have at least one of these. */
  some?: true;
}

/** The fields of what a link leads to. */
type Leads<T> = T extends { readonly leads?: infer F extends z.ZodRawShape }
  ? F
  : T extends z.ZodOptional<infer I>
    ? Leads<I>
    : never;
/** What may be asked of the records that links lead to. */
export type Links<F> = {
  [K in keyof F as F[K] extends Link | z.ZodOptional<Link> ? K : never]: WhereOf<Leads<F[K]>>;
};
export type WhereOf<F extends z.ZodRawShape> = Where<RecordOf<F>, Links<F>>;

/** A record with what came along. What this person may not see is left out, so a link may lead to nothing. */
export type Joined<F extends z.ZodRawShape, W> = [keyof W] extends [never]
  ? RecordOf<F>
  : string extends keyof W
    ? RecordOf<F>
    : Omit<RecordOf<F>, keyof W> & { [K in keyof W]: Came<K extends keyof F ? F[K] : never, W[K]> };
type Came<T, L> = L extends { of: Model; count: true }
  ? number
  : L extends { of: Model<infer G> }
    ? Joined<G, WithIn<L>>[]
    : L extends Model<infer G>
      ? RecordOf<G>[]
      : Joined<Leads<T>, WithIn<L>> | undefined;
type WithIn<L> = L extends { with: infer W } ? W : {};

/** One of them, read: whose records, by which link they hang together, and how much is wanted. */
interface Read extends Omit<Look, "of" | "by"> {
  of: Asked;
  /** The link of the other that leads here. Left out: it is ours that leads there. */
  by?: string | undefined;
}

function read(model: Asked, name: string, said: With[string] | string, question: Question): Read {
  const look: Look & { of?: Model | string } =
    said === true ? {} : typeof said === "string" || "kind" in said ? { of: said as Model } : said;
  if (!look.of) {
    const link = model.columns.find((field) => field.name === name)?.link;
    if (!link)
      throw wrong(
        `${model.name} has no link "${name}". For what leads here name the model: with: { ${name}: … }.`,
      );
    return { ...look, of: question.find(link), by: undefined };
  }
  const of = question.find(typeof look.of === "string" ? look.of : look.of.name);
  return { ...look, of, by: wayFrom(of, model.name, look.by) };
}
/** The link of the one that leads to the other. */
function wayFrom(of: Asked, to: string, said: string | undefined): string {
  const ways = of.columns.filter(({ link }) => link === to).map(({ name }) => name);
  if (said ? !ways.includes(said) : ways.length === 0)
    throw wrong(`${of.name} has no link ${said ? `"${said}" ` : ""}to ${to}.`);
  if (ways.length > 1 && !said)
    throw wrong(`${of.name} leads to ${to} in several ways. Say by: ${ways.join(" or ")}.`);
  return said ?? ways[0]!;
}
const wrong = (words: string): SawhorseError => new SawhorseError("invalid_input", words);
/** As the database takes it. */
export const upTo = (limit: number): number | null => (limit === Infinity ? null : limit);

const each = (model: Asked, all: With | undefined, question: Question): [string, Read][] =>
  Object.entries(all ?? {}).map(([name, one]) => [name, read(model, name, one, question)]);

/** One record as JSON, with what comes along. */
export function rowText(
  model: Asked,
  all: With | undefined,
  question: Question,
  times: number,
  at = "t",
): string {
  question.most = Math.max(question.most, times);
  const more = each(model, all, question).map(([name, one]) => {
    const { of, by, with: inner, count, limit, order = "-created" } = one;
    question.models.add(of.name);
    const next = `${at}w`;
    const from = `from ${hangsOn(name, one, question, at, next)}`;
    if (count) return `${text(name)}, (select count(*)::int ${from})`;
    const take = wanted(limit, question.along);
    // All of them are seldom many. Where they are, it is said.
    const usual = limit === undefined || take > question.along ? USUAL : limit;
    const row = rowText(of, inner, question, by ? times * usual : times, next);
    if (!by) return `${text(name)}, (select ${row} ${from})`;
    const some = `${from} order by ${orderText(of, order, question, next)} limit ${question.give(upTo(take), "int")}`;
    return `${text(name)}, (select coalesce(jsonb_agg(r.one), '[]') from (select ${row} as one from (select ${next}.* ${some}) ${next}) r)`;
  });
  return more.length > 0
    ? `to_jsonb(${at}) || jsonb_build_object(${more.join(", ")})`
    : `to_jsonb(${at})`;
}

const hangsOn = (
  name: string,
  { of, by, where }: Read,
  question: Question,
  at: string,
  next: string,
) =>
  `${tableOf(of.name)} ${next} where ${by ? `${next}."${by}" = ${at}.id` : `${next}.id = ${at}."${name}"`} and ${whereText(of, where, question, next)}`;

/** Which records are left when some of what comes along has to be there. */
export const someText = (model: Asked, all: With | undefined, question: Question): string =>
  each(model, all, question)
    .filter(([, { some }]) => some)
    .map(([name, one]) => ` and exists (select from ${hangsOn(name, one, question, "t", "s")})`)
    .join("");

const TITLES = ["name", "title"];
/** What people call a record of this model. */
export const titleOf = ({ columns }: Asked): string | undefined =>
  columns.find(({ name }) => TITLES.includes(name))?.name ??
  columns.find(({ type }) => type === "text")?.name;

/** What people call this record and each it leads to, by field: `{ "id": "Basil", "bed": "North" }`. */
export function namesText(model: Asked, question: Question): string {
  const own = titleOf(model);
  const names = model.columns
    .filter(({ type }) => type === "link")
    .flatMap(({ name, link }) => {
      const title = titleOf(question.find(link!));
      return title
        ? `${text(name)}, (select n."${title}" from ${tableOf(link!)} n where n.id = t."${name}")`
        : [];
    });
  return `jsonb_build_object('names', jsonb_build_object(${[`'id', t."${own ?? "id"}"`, ...names].join(", ")}))`;
}

/** Without what is empty, and without fields that are no longer described, all the way down. */
export function clean(model: Asked, row: Row, all: With | undefined, question: Question): Row {
  const along = new Map(each(model, all, question));
  const known = new Set([...model.columns.map(({ name }) => name), ...along.keys()]);
  const kept = Object.entries(withMoments(row, timesOf(model.columns))).filter(
    ([key, value]) => value !== null && known.has(key),
  );
  return Object.fromEntries(
    kept.map(([key, value]) => {
      const one = along.get(key);
      if (!one || one.count) return [key, value];
      const inside = (it: unknown) => clean(one.of, it as Row, one.with, question);
      if (!Array.isArray(value)) return [key, inside(value)];
      return [key, upToLimit(one.of.name, value, one.limit, question.along).map(inside)];
    }),
  );
}
type Row = Record<string, unknown>;
