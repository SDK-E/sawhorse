import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";

/** Longer news would not fit in what PostgreSQL carries at once. */
const LONGEST = 7000;
const AGAIN = 500;
/** A computer that went away without a word is noticed after ten seconds. PostgreSQL alone would believe in it for two hours. */
const ALIVE =
  "set tcp_keepalives_idle = 4; set tcp_keepalives_interval = 2; set tcp_keepalives_count = 3";

type Hear = (news: unknown) => void;
const nothing = () => {};

/** Ends when `set` calls back, or after a while. */
const within = (wait: number, set: (go: () => void) => () => void): Promise<void> =>
  new Promise((go) => {
    const undo = set(() => {
      clearTimeout(timer);
      go();
    });
    const timer = setTimeout(() => {
      undo();
      go();
    }, wait);
  });

/** Hears what the database tells all programs: that a call moved, and what a call says while it works. */
export class Ear {
  /** This program. A connection holds a lock of that name: when it is free, the program or its way here is gone. */
  readonly me = randomUUID();
  readonly #pool: Pool;
  readonly #hearers = new Map<string, Set<Hear>>();
  readonly #kept = new Set<PoolClient>();
  #closed = false;
  #free = nothing;

  constructor(pool: Pool) {
    this.#pool = pool;
    // Nothing else goes over this one: a program that calculates doesn't read its news, and what waits for it would break the line.
    void this.#keep((client) =>
      client.query(`${ALIVE}; select pg_advisory_lock_shared(hashtextextended('${this.me}', 0))`),
    );
    void this.#keep(async (client) => {
      client.on("notification", ({ channel, payload = "" }) => this.#heard(channel, payload));
      await client.query("listen sawhorse");
      await client.query("listen sawhorse_news");
      for (const id of this.#hearers.keys()) this.#hear(id, undefined); // something may have been missed
    });
  }

  /** A connection for as long as we live. One that breaks is opened again. */
  async #keep(begin: (client: PoolClient) => Promise<unknown>): Promise<void> {
    const again = () => setTimeout(() => void this.#keep(begin), AGAIN);
    const client = await this.#pool.connect().catch(() => undefined);
    if (this.#closed) return client?.release(true);
    if (!client) return void again();
    this.#kept.add(client);
    const broken = () => {
      if (!this.#kept.delete(client)) return; // closed, or said already
      client.release(true);
      again();
    };
    client.once("error", broken);
    await begin(client).catch(broken);
  }

  #heard(channel: string, payload: string): void {
    if (channel === "sawhorse") {
      this.#free();
      return this.#hear(payload, undefined);
    }
    const { id, news } = JSON.parse(payload) as { id: string; news: unknown };
    this.#hear(id, news);
  }

  #hear(id: string, news: unknown): void {
    for (const one of this.#hearers.get(id) ?? []) one(news);
  }

  listen(id: string, hear: Hear): () => void {
    const all = this.#hearers.get(id) ?? new Set();
    this.#hearers.set(id, all.add(hear));
    return () => {
      all.delete(hear);
      if (all.size === 0) this.#hearers.delete(id);
    };
  }

  /** When this call moves, or after a second: a message can get lost, the table can't. */
  next(id: string): Promise<void> {
    return within(1000, (go) => {
      const stop = this.listen(id, (news) => {
        if (news !== undefined) return;
        stop();
        go();
      });
      return stop;
    });
  }

  /** When there may be work. */
  rung(wait: number): Promise<void> {
    return within(wait, (go) => {
      this.#free = go;
      return nothing;
    });
  }

  ring(): void {
    this.#free();
  }

  tell(id: string, news: unknown): void {
    const text = JSON.stringify({ id, news });
    if (Buffer.byteLength(text) > LONGEST) return;
    this.#pool.query("select pg_notify('sawhorse_news', $1)", [text]).catch(nothing);
  }

  close(): void {
    this.#closed = true;
    for (const client of this.#kept) client.release(true);
    this.#kept.clear();
  }
}
