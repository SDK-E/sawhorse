import type { Field } from "./field.ts";

/** A time as JavaScript writes it, so that two can be compared as they are: `<` between texts is right when both are written alike. PostgreSQL writes one as `2027-01-05T18:00:00+00:00`. */
export const asMoment = (value: string): string =>
  value.endsWith("+00:00")
    ? `${value.slice(0, 19)}${(value.slice(19, -6) || ".").padEnd(4, "0")}Z`
    : new Date(value).toISOString();

/** As PostgreSQL writes it. What was put down under a date before 0.61 is found again by it. */
export const asKept = (value: string): string =>
  value.replace(/(?:\.0+|(\.\d*[1-9])0*)?Z$/, "$1+00:00");

/** The names of the fields that hold a time. */
export const timesOf = (fields: readonly Field[]): string[] =>
  fields.filter(({ type }) => type === "time").map(({ name }) => name);

/** The same record with its times as JavaScript writes them. */
export function withMoments<R extends object | null | undefined>(
  row: R,
  times: Iterable<string>,
): R {
  const all: Record<string, unknown> = { ...row };
  for (const name of times) if (typeof all[name] === "string") all[name] = asMoment(all[name]);
  return row && (all as R);
}
