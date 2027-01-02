import { SawhorseError } from "./error.ts";
import type { Field, Position } from "./field.ts";
import { tableOf, type Rules } from "./rule.ts";
import { whoNow } from "./save.ts";
import { columnOf } from "./shape.ts";

/**
 * What a field has to be: a value, null for empty, a list for one of several, or a comparison. `L` holds what may be said of a
 * link: what has to be true of the record it leads to.
 */
export type Where<R, L = {}> = {
  [K in keyof R]?: Test<NonNullable<R[K]>> | (K extends keyof L ? L[K] : never) | undefined;
} & ("either" extends keyof R ? {} : Either<R, L>);
interface Either<R, L> {
  /** One of these is enough: `either: [{ name: { has: words } }, { note: { has: words } }]`. */
  either?: readonly Where<R, L>[] | undefined;
}
/** A condition that may have no value would let the first record through that there is, so the types refuse it. */
export type Sure<Q> = {
  [K in keyof Q]: undefined extends Q[K]
    ? "It may be undefined. Decide first what happens then, or write null for records without one."
    : Q[K];
};
type Test<V> = V | null | readonly V[] | Comparison<V> | (V extends Position ? Near : never);
/** `{ near: here, within: 5 }`: not more than five kilometres from here, as the crow flies. */
interface Near {
  near: Position;
  within: number;
}
interface Comparison<V> {
  not?: V | null;
  above?: V;
  below?: V;
  from?: V;
  to?: V;
  /** Part of a text, or something in a list. */
  has?: V extends readonly (infer I)[] ? I : string;
}

/** What a question has to know of a model. */
export interface Asked {
  readonly name: string;
  /** With those every record has. */
  readonly columns: readonly Field[];
  readonly read: Rules;
  readonly write: Rules;
}
/** One question while it is put into words. What is compared goes into `values`, never into the text. */
export class Question {
  readonly values: unknown[] = [];
  /** Every model it looks into. */
  readonly models = new Set<string>();
  /** How many records it may bring at most. */
  most = 0;
  /** What comes along with each record ends here, also where all of it was asked for. */
  along = Infinity;
  readonly find: (name: string) => Asked;
  constructor(find: (name: string) => Asked) {
    this.find = find;
  }
  give = (value: unknown, as: string): string =>
    `$${this.values.push(as === "jsonb" ? JSON.stringify(value) : value)}::${as}`;
}

/** Nobody sees or changes one of somebody else. */
const isPrivate = ({ read, write }: Asked): boolean =>
  [...read, ...write].every((one) => [one].flat().includes("own"));

const SIGNS: Record<string, string> = {
  not: "is distinct from",
  above: ">",
  below: "<",
  from: ">=",
  to: "<=",
};

/** The condition as SQL. `at` is what the table is called in it. */
export function whereText(
  model: Asked,
  where: object | undefined,
  question: Question,
  at = "t",
): string {
  const parts = Object.entries(where ?? {})
    .filter(([, test]) => test !== undefined)
    .flatMap(([name, test]) => {
      if (!isEither(model, name, test)) return testText(model, name, test, question, at);
      return `(${test.map((one) => `(${whereText(model, one, question, at)})`).join(" or ") || "false"})`;
    });
  // The rules of the table say it too, but PostgreSQL finds no index by them: they also let the project in.
  const who = isPrivate(model) && whoNow();
  if (who) parts.push(`${at}.owner = ${question.give(who, "text")}`);
  return parts.length > 0 ? parts.join(" and ") : "true";
}

/** What is said of one field. */
function testText(model: Asked, name: string, test: unknown, question: Question, at: string) {
  const { give } = question;
  const { type, link } = fieldOf(model, name);
  const column = `${at}."${name}"`;
  const as = columnOf(type);
  if (test === null) return `${column} is null`;
  if (Array.isArray(test) && type !== "list") return `${column} = any (${give(test, `${as}[]`)})`;
  if (type === "position" && typeof test === "object" && "near" in test!)
    return nearText(column, test as Near, give);
  if (typeof test !== "object" || ["other", "position"].includes(type) || Array.isArray(test))
    return `${column} = ${give(test, as)}`;
  if (link && !("not" in test!)) return through(question, link, column, test!, `${at}x`);
  return Object.entries(test as object).map(([how, value]) => {
    if (how === "has" && type === "list") return `${column} @> ${give([value], as)}`;
    if (how === "has") return `position(lower(${give(value, "text")}) in lower(${column})) > 0`;
    if (!Object.hasOwn(SIGNS, how)) throw unknown(model, `where.${name}.${how}`);
    return `${column} ${SIGNS[how]} ${give(value, as)}`;
  });
}

/** A model with a field of that name keeps it. */
const isEither = (model: Asked, name: string, test: unknown): test is readonly object[] =>
  name === "either" && Array.isArray(test) && !model.columns.some((field) => field.name === name);

/** The way over the round earth, by the formula of half angles. Right also where the days change, and at the poles. */
function nearText(column: string, { near, within }: Near, give: Question["give"]): string {
  const half = (of: keyof Position, here: string) =>
    `sin(radians((${column}->>'${of}')::float8 - ${here}) / 2) ^ 2`;
  const latitude = give(near?.latitude, "float8");
  const level = `cos(radians(${latitude})) * cos(radians((${column}->>'latitude')::float8))`;
  return `12742 * asin(sqrt(least(1, ${half("latitude", latitude)} + ${level} * ${half("longitude", give(near?.longitude, "float8"))}))) <= ${give(within, "float8")}`;
}

/** What has to be true of the record a link leads to. */
function through(question: Question, link: string, column: string, test: object, at: string) {
  const other = question.find(link);
  question.models.add(link);
  return `exists (select from ${tableOf(link)} ${at} where ${at}.id = ${column} and ${whereText(other, test, question, at)})`;
}

/** `"name"`, `"-name"`, or by something of the record a link leads to: `"bed.name"`. */
export function orderText(model: Asked, order: string, question: Question, at = "t"): string {
  const down = order.startsWith("-");
  const [name = "", theirs] = (down ? order.slice(1) : order).split(".");
  const { link } = fieldOf(model, name);
  let by = `${at}."${name}"`;
  if (theirs !== undefined) {
    if (!link) throw unknown(model, order);
    const { name: field } = fieldOf(question.find(link), theirs);
    question.models.add(link);
    by = `(select o."${field}" from ${tableOf(link)} o where o.id = ${by})`;
  }
  return `${by} ${down ? "desc nulls last" : "asc"}, ${at}.id`;
}

export function fieldOf(model: Asked, name: string): Field {
  const found = model.columns.find((field) => field.name === name);
  if (!found) throw unknown(model, name);
  return found;
}

const unknown = ({ name }: Asked, what: string): SawhorseError =>
  new SawhorseError("invalid_input", `The model "${name}" knows no "${what}".`);
