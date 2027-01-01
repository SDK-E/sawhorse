import { createHash } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import type { Pool, PoolClient } from "pg";
import { again } from "./database.ts";
import { broke } from "./measures.ts";
import { quoted, tableOf } from "./rule.ts";

/** What a table is often read by: `["place", "-issued"]`, as in `order`. */
export type Index = readonly string[];
interface Indexed {
  readonly name: string;
  readonly index?: readonly Index[] | undefined;
}

/** In the order of a list, with the id at the end as there, so that a page of it is read straight from here. */
const columnOf = (by: string): string =>
  by.startsWith("-") ? `${quoted(by.slice(1))} desc nulls last` : quoted(by);

/** Known by " by ", which no name of a table or field can hold. PostgreSQL cuts a name after 63 letters. */
function nameOf(table: string, index: Index): string {
  const name = `${table} by ${index.join(" ")}`;
  if (name.length <= 63) return name;
  const rest = createHash("sha256").update(name).digest("hex").slice(0, 12);
  return `${table.slice(0, 40)} by ${rest}`;
}

/** By name, and what follows it in SQL. */
function wantedOf({ name, index = [] }: Indexed): Map<string, string> {
  const table = tableOf(name);
  return new Map(
    index.map((one) => [
      nameOf(table.slice(1, -1), one),
      `on ${table} (${[...one.map(columnOf), "id"].join(", ")})`,
    ]),
  );
}

const THERE = `select c.relname as name, i.indisvalid as good from pg_index i join pg_class c on c.oid = i.indexrelid
  where i.indrelid = to_regclass($1) and c.relname like '% by %'`;

/** Makes what is missing and takes away what nobody wants any more. What somebody made by hand under a name of their own stays. */
async function bring(client: PoolClient, models: readonly Indexed[], how: string): Promise<void> {
  for (const model of models) {
    const wanted = wantedOf(model);
    const { rows } = await client.query<{ name: string; good: boolean }>(THERE, [
      tableOf(model.name),
    ]);
    for (const { name, good } of rows)
      if (good && wanted.has(name)) wanted.delete(name);
      else await client.query(`drop index ${how} if exists ${quoted(name)}`);
    for (const [name, on] of wanted)
      await client.query(`create index ${how} ${quoted(name)} ${on}`);
  }
}

const LOCK = 7299;
/** One program makes them, and the others look again later. They must not wait in the database: the one that makes an index waits for whoever waits there. So the number is for this alone. */
async function inTurn(client: PoolClient, signal: AbortSignal, work: () => Promise<void>) {
  const isMine = async () =>
    (await client.query(`select pg_try_advisory_lock(${LOCK}) as mine`)).rows[0].mine as boolean;
  while (!(await isMine())) await wait(500, undefined, { signal, ref: false });
  try {
    await work();
  } finally {
    await client.query(`select pg_advisory_unlock(${LOCK})`);
  }
}

/** Keeps the indexes of the models: beside everything else on a server, so that nobody waits who writes. What goes wrong is tried again at the next start. */
export function indexing(pool: Pool, inside: boolean) {
  const end = new AbortController();
  const beside = async (models: readonly Indexed[]) => {
    const client = await pool.connect();
    const leave = () => client.release(true); // the database finishes what it began
    end.signal.addEventListener("abort", leave, { once: true });
    try {
      await inTurn(client, end.signal, () => bring(client, models, "concurrently"));
    } finally {
      end.signal.removeEventListener("abort", leave);
      if (!end.signal.aborted) client.release();
    }
  };
  const failed = (error: Error) => {
    if (end.signal.aborted) return;
    console.warn(`An index can't be made: ${error.message}`);
    broke(error, "index");
  };
  return {
    async keep(models: readonly Indexed[]): Promise<void> {
      if (!inside) return void again(() => beside(models)).catch(failed);
      const client = await pool.connect();
      await bring(client, models, "").finally(() => client.release());
    },
    end: () => end.abort(),
  };
}
