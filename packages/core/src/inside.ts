import type { PGlite, Results } from "@electric-sql/pglite";
import { EventEmitter } from "node:events";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import pg, { type PoolClient, type QueryResult } from "pg";
import { prepareValue } from "pg/lib/utils.js";
import { SawhorseError } from "./error.ts";

type Answer = QueryResult | QueryResult[];

/** How long a query waits for somebody else's transaction before it says so. */
const PATIENCE = 10_000;

/** One connection, so one transaction at a time: the others wait for their turn. */
class Turn {
  #last: Promise<void> = Promise.resolve();

  async take(): Promise<() => void> {
    const before = this.#last;
    let free!: () => void;
    this.#last = new Promise((done) => (free = done));
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<never>((_, no) => {
      timer = setTimeout(() => {
        void before.then(free);
        no(
          new SawhorseError(
            "core.database_busy",
            "A query waited ten seconds for an open transaction. Inside a transaction use its own client, or the two wait for each other. This only happens in the database inside the process.",
          ),
        );
      }, PATIENCE);
    });
    await Promise.race([before, late]).finally(() => clearTimeout(timer));
    return free;
  }
}

/** Values go in and come out as `pg` does it, so that one program can't tell the two apart. */
const asText = new Proxy({}, { get: () => (value: unknown) => value });
const readers = new Proxy({}, { get: (_, type) => pg.types.getTypeParser(Number(type), "text") });
const HOW = { parsers: readers, serializers: asText };

const asPg = ({ rows, fields, command = "", rowCount, affectedRows }: Results): QueryResult =>
  ({ rows, fields, command, rowCount: rowCount ?? affectedRows ?? rows.length, oid: 0 }) as never;

class InsideClient extends EventEmitter {
  readonly #open: () => Promise<PGlite>;
  readonly #turn: Turn;
  readonly #heard = new Set<string>();
  #free: (() => void) | undefined;
  #deaf: (() => void) | undefined;

  constructor(open: () => Promise<PGlite>, turn: Turn) {
    super();
    this.#open = open;
    this.#turn = turn;
  }

  async query(text: string, values: readonly unknown[] = []): Promise<Answer> {
    const db = await this.#open();
    const free = this.#free ?? (await this.#turn.take());
    try {
      this.#listen(db, text);
      return await send(db, text, values);
    } finally {
      this.#free = db.isInTransaction() ? free : undefined;
      if (!this.#free) free();
    }
  }

  release(): void {
    this.#deaf?.();
    this.#heard.clear();
    if (this.#free) void this.query("rollback");
  }

  #listen(db: PGlite, text: string): void {
    const channel = /^listen (\w+)$/.exec(text)?.[1];
    if (!channel) return;
    this.#heard.add(channel);
    this.#deaf ??= db.onNotification((from, payload) => {
      if (this.#heard.has(from)) this.emit("notification", { channel: from, payload });
    });
  }
}

async function send(db: PGlite, text: string, values: readonly unknown[]): Promise<Answer> {
  if (values.length > 0) return asPg(await db.query(text, values.map(prepareValue), HOW));
  const all = (await db.exec(text, HOW)).map(asPg);
  return all.length === 1 ? (all[0] as QueryResult) : all;
}

/** A pool of `pg` in everything a part asks of one, over a PostgreSQL that runs inside this process. */
export class InsidePool extends EventEmitter {
  readonly #turn = new Turn();
  readonly #place: string | undefined;
  #db: Promise<PGlite> | undefined;
  #unlock: (() => void) | undefined;

  /** A folder to keep it in. Left out: only in memory. */
  constructor(place?: string) {
    super();
    this.#place = place && resolve(place);
  }

  #open = (): Promise<PGlite> => (this.#db ??= this.#start());

  async #start(): Promise<PGlite> {
    const { PGlite } = await import("@electric-sql/pglite");
    if (!this.#place) return PGlite.create();
    this.#unlock = await lock(this.#place);
    return PGlite.create(this.#place);
  }

  async connect(): Promise<PoolClient> {
    await this.#open();
    return new InsideClient(this.#open, this.#turn) as unknown as PoolClient;
  }

  query(text: string, values?: unknown[]): Promise<Answer> {
    return new InsideClient(this.#open, this.#turn).query(text, values);
  }

  async end(): Promise<void> {
    const db = await this.#db;
    await db?.close();
    this.#unlock?.();
  }
}

async function hasGone(process: number): Promise<boolean> {
  for (const late = Date.now() + 2000; isAlive(process); await wait(100))
    if (Date.now() > late) return false;
  return true;
}

/** Two processes on one folder would destroy it, so the second is told who has it. */
async function lock(place: string): Promise<() => void> {
  const file = `${place}.lock`;
  mkdirSync(dirname(file), { recursive: true });
  const holder = existsSync(file) ? Number(readFileSync(file, "utf8")) : undefined;
  // One that was just stopped needs a moment to go.
  if (holder && holder !== process.pid && !(await hasGone(holder)))
    throw new SawhorseError(
      "core.database_in_use",
      `The database in ${place} is open in another process (${holder}). Stop that one, or set DATABASE_URL to a PostgreSQL that takes several.`,
    );
  writeFileSync(file, String(process.pid));
  return () => rmSync(file, { force: true });
}

function isAlive(process_id: number): boolean {
  try {
    return process.kill(process_id, 0);
  } catch {
    return false;
  }
}
