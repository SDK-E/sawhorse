import pg, { type Pool, type PoolClient } from "pg";
import { SawhorseError } from "./error.ts";
import { InsidePool } from "./inside.ts";
import { missing, tables } from "./tables.ts";

/** A PostgreSQL on a server, or one that runs inside this process. */
export interface Database {
  readonly pool: Pool;
  /** One process and one connection: nobody else can be at work on it. */
  readonly inside: boolean;
}

/** What our own connections broke with. */
export const cuts = new WeakSet<Error>();

/** `postgres://…` for a server. `file:` and a folder, or `memory:`, for one inside the process. */
export function openDatabase(address: string): Database {
  if (address === "memory:") return { pool: new InsidePool() as unknown as Pool, inside: true };
  if (address.startsWith("file:"))
    return { pool: new InsidePool(address.slice(5)) as unknown as Pool, inside: true };
  if (!/^postgres(ql)?:/.test(address))
    throw new SawhorseError(
      "not_configured",
      'A database is "postgres://user:password@host/name", or "file:" and a folder.',
    );
  const pool = new pg.Pool({ connectionString: address, max: 12 });
  // A connection that breaks is replaced by itself. Without this it would end the program.
  pool.on("error", () => {});
  pool.on("connect", (client) => client.on("error", (error) => cuts.add(error)));
  return { pool, inside: false };
}

/** All of it or nothing. Programs that start at the same time wait for each other here. */
export async function together(
  pool: Pool,
  work: (client: PoolClient) => Promise<void>,
): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("select pg_advisory_xact_lock(7294)");
    await work(client);
    await client.query("commit");
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}

/** Brings the machine's own tables up to date. */
export const prepare = ({ pool }: Database): Promise<void> =>
  together(pool, async (client) => {
    await client.query(`do $$ begin if current_setting('server_version_num')::int < 170000 then
      raise 'Sawhorse needs PostgreSQL 17 or newer. This one is %.', current_setting('server_version'); end if; end $$;
      create schema if not exists sawhorse; create table if not exists sawhorse.version (version int not null)`);
    const { rows } = await client.query("select max(version) as at from sawhorse.version");
    const at: number = rows[0].at ?? 0;
    for (const text of await missing(client, at)) await client.query(text);
    if (at < tables.length)
      await client.query("insert into sawhorse.version values ($1)", [tables.length]);
  });
