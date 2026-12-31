import { SawhorseError } from "./error.ts";
import { quoted, tableOf, text } from "./rule.ts";
import { literal, type Described, type Steps } from "./shape.ts";

/** What may not happen at the same time. */
export interface Apart<K extends string = string> {
  /** When it begins and when it ends: two times, or two days with all of the last one. No end: for ever. */
  of: readonly [K, K];
  /** Only among those with the same: one room, one doctor. Left out: among all. */
  for?: K | readonly K[];
  /** Of two days, the last one is free again for the next: a room in a hotel. */
  nights?: boolean;
  /** Only these count: `{ cancelled: false }`. */
  where?: { readonly [L in K]?: string | number | boolean };
}

/** What is to be done when the rule is new or another one. Gives it back as text, to be kept. */
export function keepApart(model: Described, before: string | undefined, steps: Steps): string {
  const [apart, table] = [apartText(model), tableOf(model.name)];
  if (apart === (before ?? "")) return apart;
  // At first it was called "apart" everywhere, so only one model of a project could have it.
  if (before)
    steps.first.push(
      `alter table ${table} drop constraint if exists apart, drop constraint if exists ${named(model.name)}, drop constraint forward`,
      `drop trigger in_line on ${table}`,
    );
  if (apart)
    steps.later.push(
      `alter table ${table} ${apart}`,
      `create trigger in_line before insert or update on ${table} for each row execute function sawhorse.in_line(${[model.noOverlap?.for ?? []].flat().map(text).join(", ")})`,
    );
  return apart;
}

/** Behind it stands an index, and of those there is only one of each name. */
const named = (model: string): string => quoted(`${model}_apart`);
const number = (one: string): string => `hashtextextended(${one}::text, 0)`;
/** PostgreSQL itself keeps them apart, however many ask at once. What has to be the same is compared by its number, for which it needs nothing installed. */
function apartText({ name, fields, noOverlap }: Described): string {
  if (!noOverlap) return "";
  const { of, for: same = [], where = {}, nights } = noOverlap;
  const typeOf = (one: string) => fields.find((field) => field.name === one)?.type;
  const [from, to] = of.map(quoted);
  const range = { date: "daterange", time: "tstzrange" }[typeOf(of[0]) as string];
  if (!range || typeOf(of[0]) !== typeOf(of[1]))
    throw new SawhorseError(
      "not_configured",
      `The model "${name}": noOverlap is of two fields that are both field.date() or both field.time().`,
    );
  const whole = range === "daterange" && !nights;
  const alike = [same].flat().map(quoted);
  const all = [
    ...alike.map((one) => `int8range(${number(one)}, ${number(one)}, '[]') with &&`),
    `${range}(${from}, ${to}${whole ? ", '[]'" : ""}) with &&`,
  ];
  const counts = [
    ...[from, ...alike].map((one) => `${one} is not null`),
    ...Object.entries(where).map(([one, is]) => `${quoted(one)} = ${literal(is, typeOf(one)!)}`),
  ];
  return `add constraint forward check (${from} <${whole ? "=" : ""} ${to}), add constraint ${named(name)} exclude using gist (${all.join(", ")}) where (${counts.join(" and ")})`;
}
