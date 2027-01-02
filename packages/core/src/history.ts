import type { Field } from "./field.ts";
import { timesOf, withMoments } from "./moment.ts";
import { SawhorseError } from "./error.ts";
import { tableOf } from "./rule.ts";
import { sql } from "./save.ts";

/** One change of a record, with only the fields that it changed. */
export interface Version<R = Record<string, unknown>> {
  at: string;
  /** Who began it. Null: the project itself. */
  by: string | null;
  /** The action it happened in. */
  action: string;
  /** The agent that did it for them. */
  agent: string | null;
  /** How it was. Null: it was made here. */
  before: Partial<R> | null;
  /** How it was then. Null: it was removed, and came back later. */
  after: Partial<R> | null;
}
type Made = { name: string; columns: readonly Field[]; noHistory: boolean };
type Row = Omit<Version, "action" | "at"> & { name: string; at: Date };

/** The newest first. Only for who may change the record: for everybody else there is none. */
export async function historyOf(
  { name: model, columns, noHistory }: Made,
  id: string,
  { limit = 100, skip = 0 }: { limit?: number; skip?: number } = {},
): Promise<Version[]> {
  if (noHistory)
    throw new SawhorseError(
      "conflict",
      `${model} keeps no history: its model says so. What was written down before is still in sawhorse.every_change.`,
    );
  const text = `select name, who as by, agent, at, before, after from sawhorse.history
    where model = $1 and record = $2 and coalesce(before, after) is not null order by id desc limit $3 offset $4`;
  const rows = await sql<Row>(text, [tableOf(model).slice(1, -1), id, limit, skip]);
  if (rows.length === 0 && skip === 0)
    throw new SawhorseError("not_found", `There is no such ${model} that this person may change.`);
  const news = (one: object | null, other: object | null) =>
    one && withMoments(differing(one, other ?? {}), timesOf(columns));
  return rows.map(({ name, at, before, after, ...row }) => ({
    ...row,
    action: name,
    at: at.toISOString(),
    before: news(before, after),
    after: news(after, before),
  }));
}

/** What the one says otherwise than the other. */
const differing = (one: object, other: object): Record<string, unknown> => {
  const said = new Map(Object.entries(other));
  return Object.fromEntries(
    Object.entries(one).filter(
      ([key, value]) =>
        !["id", "created"].includes(key) &&
        JSON.stringify(value ?? null) !== JSON.stringify(said.get(key) ?? null),
    ),
  );
};
