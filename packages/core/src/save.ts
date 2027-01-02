import { AsyncLocalStorage } from "node:async_hooks";
import type { Pool, PoolClient } from "pg";
import type { Call } from "./call.ts";
import { SawhorseError } from "./error.ts";
import { warnOfSlow } from "./more.ts";

/** Without a call it can only read. */
type Person = Pick<Call, "who" | "agent"> & { id: string | null; language?: string | null };

const STOPPED = "57014";

/** One transaction as one person, opened when the project's code first asks the database something. */
export class Save {
  readonly #pool: Pool;
  readonly #call: Person;
  /** False: an agent, which is only what everybody is. */
  whole: boolean;
  /** Who the database takes this for just now. */
  #as: "person" | "project" = "person";
  #client: Promise<PoolClient> | undefined;
  #last: Promise<unknown> = Promise.resolve();

  /** For how many milliseconds one question may take. Left out: for as long as it needs. */
  readonly #most: number | undefined;

  constructor(pool: Pool, call: Person, whole: boolean, most?: number) {
    this.#pool = pool;
    this.#call = call;
    this.whole = whole;
    this.#most = most;
  }

  get id(): string | null {
    return this.#call.id;
  }

  get who(): string | null {
    return this.#call.who;
  }

  get language(): string | null | undefined {
    return this.#call.language;
  }

  get open(): boolean {
    return this.#client !== undefined;
  }

  async query<R>(
    text: string,
    values: unknown[],
    as: "person" | "project" = "person",
  ): Promise<R[]> {
    const client = await (this.#client ??= this.#begin());
    // One after the other, so nothing of another task comes between who asks and what is asked.
    const asked = this.#last.then(async () => {
      if (as !== this.#as) await this.#enter(client, as);
      const began = performance.now();
      const given = await client.query(text, values).catch((error) => this.#tooLong(error, text));
      return { rows: given.rows, took: performance.now() - began };
    });
    this.#last = asked.catch(() => {});
    const { rows, took } = await asked;
    warnOfSlow(text, took);
    return rows as R[];
  }

  /** What is said again when all the rest is taken back. */
  readonly #stays: [text: string, values: unknown[]][] = [];
  /** Something of our own that stays, also when this call fails. Never a second connection while we hold one: many at once would wait for each other. */
  async aside<R>(text: string, values: unknown[]): Promise<R[]> {
    if (!this.#client) return (await this.#pool.query(text, values)).rows;
    const client = await this.#client;
    const asked = this.#last.then(async () => {
      await client.query("reset role");
      const { rows } = await client.query(text, values);
      this.#stays.push([text, values]);
      await this.#enter(client, this.#as);
      return rows as R[];
    });
    this.#last = asked.catch(() => {});
    return asked;
  }

  /** PostgreSQL doesn't say which question it was that it stopped. */
  #tooLong(error: Error & { code?: string }, text: string): never {
    if (error.code !== STOPPED || this.#most === undefined) throw error;
    const words = text.replace(/\s+/g, " ").slice(0, 300);
    throw new Error(
      `A question to the database took longer than ${this.#most / 1000} seconds and was stopped. An index in the model may help: ${words}`,
      { cause: error },
    );
  }

  async #enter(client: PoolClient, as: "person" | "project"): Promise<void> {
    this.#as = as;
    const { id, who, agent } = this.#call;
    const given = as === "person" ? [id, who, agent, this.whole] : [id, null, null, true];
    await client.query("reset role");
    await client.query("select sawhorse.enter($1, $2, $3, $4)", given);
  }

  async #begin(): Promise<PoolClient> {
    const client = await this.#pool.connect();
    await client.query(this.#call.id === null ? "begin read only" : "begin");
    if (this.#most !== undefined) await client.query(`set local statement_timeout = ${this.#most}`);
    await this.#enter(client, "person");
    return client;
  }

  /** The machine's last word, in the same transaction as what the project's code wrote. False: not ours any more. */
  async end(text: string, values: unknown[]): Promise<boolean> {
    if (!this.#client) return (await this.#pool.query(text, values)).rows[0].mine;
    const client = await this.#client;
    await this.#last;
    await client.query("reset role");
    const mine: boolean = (await client.query(text, values)).rows[0].mine;
    await this.#close(client, mine ? "commit" : "rollback");
    return mine;
  }

  async drop(): Promise<void> {
    const client = await this.#client?.catch(() => undefined);
    await this.#last;
    if (!client) return;
    await this.#close(client, "rollback");
    for (const [text, values] of this.#stays) await this.#pool.query(text, values);
  }

  async #close(client: PoolClient, how: "commit" | "rollback"): Promise<void> {
    this.#client = undefined;
    try {
      await client.query(how);
      client.release();
    } catch (error) {
      client.release(error as Error);
      if (how === "commit") throw error;
    }
  }
}

const now = new AsyncLocalStorage<{ save: Save; project?: boolean; language?: string }>();

/** Runs the project's code. All it asks the database is saved together with its end, or not at all. */
export const saving = <T>(save: Save, work: () => T): T => now.run({ save }, work);

/** Only looks: what it writes is taken back. */
export async function looking<T>(save: Save, work: () => Promise<T>): Promise<T> {
  try {
    return await saving(save, work);
  } finally {
    await save.drop();
  }
}

const outside = (what: string) =>
  new SawhorseError(
    "core.outside_a_call",
    `${what} works inside execute, where it's known who asks. Put this in an action.`,
  );
const here = (what: string) => {
  const store = now.getStore();
  if (store) return store;
  throw outside(what);
};

/** Rows from the project's own tables, as the person who asks. */
export async function sql<R = Record<string, unknown>>(
  text: string,
  values: unknown[] = [],
): Promise<R[]> {
  const { save, project } = here("The database");
  return save.query<R>(text, values, project ? "project" : "person");
}

/** Something of our own beside what the project's code saves. */
export const aside = <R>(
  what: string,
  text: (call: string) => [text: string, values: unknown[]],
): Promise<R[]> => {
  const { save } = here(what);
  if (save.id === null) throw outside(what);
  return save.aside<R>(...text(save.id));
};

/** Inside, the project itself asks: it may see and change every record. */
export const asProject = <T>(work: () => T): T =>
  now.run({ ...here("asProject"), project: true }, work);

/** Who asks. Null: the project itself, or it isn't known here. */
export const whoNow = (): string | null => {
  const store = now.getStore();
  return !store || store.project ? null : store.save.who;
};
/** Whether the project itself asks, although somebody began it. */
export const isProject = (): boolean => now.getStore()?.project === true;
/** The language of whoever asks, as far as it is known. */
export const languageNow = (): string | null | undefined => {
  const store = now.getStore();
  return store?.language ?? store?.save.language;
};
/** Inside, everything is said in this language. */
export const speaking = <T>(language: string, work: () => T): T =>
  now.run({ ...here("This"), language }, work);
