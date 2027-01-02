import { SawhorseError } from "./error.ts";
import type { Field } from "./field.ts";

/**
 * Who may. `own`: whoever owns the record. `organization`: everybody of the organization it was made in. `role:keeper`: people with this role. `with:tool`: whoever may see the
 * record this field links to. `key:tool`: the key of that record, and nobody else. `when:published`: that field says yes; `when:state=open`: it says this. `sql:…`: anything PostgreSQL can answer about a row.
 */
export type Rule =
  | "own"
  | "everybody"
  | "signed-in"
  | "organization"
  | `role:${string}`
  | `with:${string}`
  | `key:${string}`
  | `when:${string}`
  | `sql:${string}`;

/** One of them is enough. Those in a list of their own only count together: `["own", ["organization", "when:published"]]`. */
export type Rules = readonly (Rule | readonly Rule[])[];

/** Quoted for PostgreSQL. */
export const quoted = (name: string): string => `"${name.replaceAll('"', '""')}"`;
export const text = (value: string): string => `'${value.replaceAll("'", "''")}'`;
export const tableOf = (model: string): string => quoted(model.replaceAll("-", "_"));

const WHO = "(select nullif(current_setting('app.who', true), ''))";
const ORGANIZATION = "(select nullif(current_setting('app.org', true), ''))";
const HAS = (role: string) =>
  `${text(role)} = any ((select nullif(current_setting('app.roles', true), '')::text[])::text[])`;
const SAME_ORGANIZATION = `split_part(owner, '@', 2) = ${ORGANIZATION}`;

/** The rules as one condition of PostgreSQL. The project itself always may. */
export function conditionOf(rules: Rules, fields: readonly Field[], table: string): string {
  const all = rules.map((one) =>
    typeof one === "string"
      ? partOf(one, fields, table)
      : `(${one.map((rule) => partOf(rule, fields, table)).join(" and ") || "false"})`,
  );
  return `coalesce(${[HAS("project"), ...all].join(" or ")}, false)`;
}
const SIMPLE: Readonly<Record<string, string>> = {
  own: `owner = ${WHO}`,
  everybody: "true",
  "signed-in": HAS("user"),
  organization: SAME_ORGANIZATION,
};
function partOf(rule: Rule, fields: readonly Field[], table: string): string {
  const [kind = "", ...rest] = rule.split(":");
  const what = rest.join(":");
  if (!what && SIMPLE[kind]) return SIMPLE[kind];
  // A role inside an organization reaches what was made there, and no further.
  if (kind === "role")
    return what.startsWith("organization:") ? `${HAS(what)} and ${SAME_ORGANIZATION}` : HAS(what);
  if (kind === "sql") return `(${what})`;
  const found = kind === "key" ? byKey(what, fields, table) : byField(kind, what, fields, table);
  if (found) return found;
  throw new SawhorseError("not_configured", `"${rule}" is no rule. ${KNOWN}`);
}
/** The record whose key asks, or one that links to it. */
function byKey(name: string, fields: readonly Field[], table: string): string | undefined {
  const own = name === "id" ? table.slice(1, -1).replaceAll("_", "-") : undefined;
  const model = own ?? fields.find((field) => field.name === name)?.link;
  const start = `record:${model}:`;
  const record = `substr(split_part(${WHO}, '@', 1), ${start.length + 1})`;
  return model && `${quoted(name)} = (select ${record} where ${WHO} like ${text(`${start}%`)})`;
}
/** What a record says of itself decides. */
function byField(
  kind: string,
  what: string,
  fields: readonly Field[],
  table: string,
): string | undefined {
  const [name = "", said] = what.split(/=(.*)/s);
  const { link, type, options } = fields.find((field) => field.name === name) ?? {};
  if (kind === "with" && link)
    return `exists (select from ${tableOf(link)} other where other.id = ${table}.${quoted(name)})`;
  if (kind !== "when") return undefined;
  if (type === "boolean" && said === undefined) return quoted(name);
  return said !== undefined && options?.includes(said)
    ? `${quoted(name)} = ${text(said)}`
    : undefined;
}
const KNOWN =
  'A rule is "own", "everybody", "signed-in", "organization", "role:…" with a role, "with:…" or "key:…" with a field that is a link, "when:…" with a yes-or-no field or "when:state=open" with a choice, or "sql:…".';
