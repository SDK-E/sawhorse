import { SawhorseError } from "./error.ts";
import type { Field } from "./field.ts";
import { tableOf } from "./rule.ts";
import { usualZone } from "./zone.ts";
import { whereText, type Asked, type Question } from "./where.ts";

/** How a time is written down for each step: so that the order of the words is the order of time. */
const STEPS = {
  day: "YYYY-MM-DD",
  week: 'IYYY-"W"IW',
  month: "YYYY-MM",
  quarter: 'YYYY-"Q"Q',
  year: "YYYY",
} as const;
type Step = keyof typeof STEPS;
type Name<R> = keyof R & string;
/** A field, or a time in steps: `"kind"`, `"paidOn:month"`. */
export type GroupBy<R> = Name<R> | `${Name<R>}:${Step}`;

export interface GroupOptions<W, B, S> {
  /** What those in one group have in common: `["paidOn:month", "kind"]`. Left out: all are one group. */
  by?: B | readonly B[] | undefined;
  /** The numbers to add up. Each group has its `count` anyway. */
  sum?: S | readonly S[] | undefined;
  where?: W | undefined;
  /** Where a day of a time begins: `"Europe/Paris"`. Left out: the one of the project. */
  zone?: string | undefined;
  /** True: each group has `names` too, what people call what its links lead to. */
  names?: boolean | undefined;
}
/** One group. A field that is empty in all of them is left out. */
export type Group<R, B extends string, S extends string> = {
  count: number;
  names?: Readonly<Record<string, string>>;
} & { [K in S]: number } & {
  [K in B as K extends `${infer N}:${string}` ? N : K]?: K extends `${string}:${string}`
    ? string
    : K extends keyof R
      ? R[K]
      : never;
};

const ALONE = new Set(["text", "choice", "boolean", "number", "link", "person", "date"]);
/** More than that nobody looks at, and it is never cut in silence. */
export const MOST_GROUPS = 10_000;
const wrong = (words: string): SawhorseError => new SawhorseError("invalid_input", words);
const all = <T>(one: T | readonly T[] | undefined): readonly T[] =>
  one === undefined ? [] : Array.isArray(one) ? one : [one as T];

function fieldOf({ name, columns: fields }: Asked, asked: string): Field {
  const field = fields.find((one) => one.name === asked);
  if (!field) throw wrong(`${name} has no field "${asked}".`);
  return field;
}

/** What one group has in common, as SQL. */
function commonText(model: Asked, asked: string, zone: () => string): [name: string, text: string] {
  const [name = "", step] = asked.split(":");
  const { type } = fieldOf(model, name);
  const isTime = type === "time" || type === "date";
  if (step === undefined) {
    if (ALONE.has(type)) return [name, `t."${name}"`];
    throw wrong(
      isTime ? `Every moment would be a group. Say "${name}:day".` : `Nothing goes by "${name}".`,
    );
  }
  if (!isTime) throw wrong(`"${name}" is no time, so it has no ${step}.`);
  const words = Object.hasOwn(STEPS, step) && STEPS[step as Step];
  if (!words) throw wrong(`"${step}" is none of ${Object.keys(STEPS).join(", ")}.`);
  const day = type === "date" ? `t."${name}"` : `t."${name}" at time zone ${zone()}`;
  return [name, `to_char(${day}, '${words}')`];
}

/** Dollars and yen are never added up. */
function sumText(model: Asked, name: string, by: readonly string[]): string {
  const { type, currency = "" } = fieldOf(model, name);
  if (type !== "number" && type !== "money") throw wrong(`"${name}" is not a number.`);
  if (model.columns.some((one) => one.name === currency) && !by.includes(currency))
    throw wrong(`"${name}" is in several currencies. Say by: "${currency}".`);
  return `coalesce(sum(t."${name}"::numeric), 0)::float8 as "${name}"`;
}

function mustBeZone(zone: string): string {
  try {
    Intl.DateTimeFormat("en", { timeZone: zone });
  } catch {
    throw wrong(`There is no time zone ${zone}.`);
  }
  return zone;
}

/** The whole question. `nameOf` gives what people call a record of a model. */
export function groupsText(
  model: Asked,
  options: GroupOptions<object, string, string>,
  question: Question,
  nameOf: (link: string) => string | undefined,
): string {
  const by = all(options.by);
  const named = mustBeZone(options.zone ?? usualZone());
  const zone = () => question.give(named, "text");
  const common = by.map((one) => commonText(model, one, zone));
  const names = common.flatMap(([name]) => {
    const { link } = fieldOf(model, name);
    const title = options.names && link && nameOf(link);
    return title
      ? `'${name}', (select n."${title}" from ${tableOf(link)} n where n.id = t."${name}")`
      : [];
  });
  const columns = [
    ...common.map(([name, text]) => `${text} as "${name}"`),
    "count(*)::int as count",
    ...all(options.sum).map((name) => sumText(model, name, by)),
    ...(options.names
      ? [`jsonb_strip_nulls(jsonb_build_object(${names.join(", ")})) as names`]
      : []),
  ];
  const places = common.map((_, at) => at + 1).join(", ");
  return `select ${columns.join(", ")} from ${tableOf(model.name)} t where ${whereText(model, options.where, question)}
    ${places && `group by ${places} order by ${places}`} limit ${MOST_GROUPS + 1}`;
}
