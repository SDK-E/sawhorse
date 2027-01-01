import type { Pool } from "pg";
import { SawhorseError } from "./error.ts";

/** One thing that happened, happens or will happen. */
export interface Call {
  readonly id: string;
  /** The call that made this one. */
  readonly parent: string | null;
  readonly name: string;
  readonly key: string;
  readonly who: string | null;
  /** What did it in that person's name. */
  readonly agent: string | null;
  /** Of a question: the role that has to answer. Null: whoever asked. */
  readonly asks: string | null;
  readonly input: unknown;
  /** What came of it. Of a failed one: the code of its error and what goes with it. */
  readonly output: unknown;
  /** What went wrong, in words. */
  readonly trouble: string | null;
  readonly status: "queued" | "running" | "waiting" | "begun" | "done" | "failed";
  readonly at: Date;
  readonly ended: Date | null;
  readonly turn: number;
  readonly tries: number;
  /** Somebody waits for it, or for a call above it. */
  readonly ahead: boolean;
  readonly wake: number;
  /** The key for an outside company. */
  readonly outside: string;
}

export interface NewCall {
  name: string;
  key: string;
  input: unknown;
  who: string | null;
  /** Left out: that of the call above. */
  agent?: string | undefined;
  asks?: string | undefined;
  parent?: string | null;
  status?: "queued" | "waiting" | "done";
  due?: Date | undefined;
  /** Somebody waits for it: it goes before what happens by itself. */
  ahead?: boolean;
  /** A person answers this before it runs. */
  ask?: Why | undefined;
}

/** Why a person is asked: it is how it was made, or an agent read what strangers wrote. */
export type Why = "ask" | "stranger";

/** A call that is ours to run, with what its person is at this moment. */
export interface Taken extends Call {
  readonly roles: readonly string[];
  /** What a person was asked before it could begin. */
  readonly why: Why | null;
  /** Theirs, once they said something here. */
  readonly language: string | null;
}

/** Written down once: the same name and key is the same call. */
export async function note(pool: Pick<Pool, "query">, made: NewCall): Promise<Call> {
  const { name, key, input, who, parent = null, status = "queued", due = new Date() } = made;
  const { agent = null, asks = null, ask, ahead = false } = made;
  const given = [name, key, JSON.stringify(input ?? null), who, parent, agent, asks];
  const { rows } = await (ask
    ? pool.query("select * from sawhorse.note_asked($1, $2, $3, $4, $5, $6, $7, $8)", [
        ...given,
        ask,
      ])
    : pool.query(
        "select (call).* from sawhorse.note($1, $2, $3, $4, $5, $8, null, $9, $6, $7, $10)",
        [...given, status, due, ahead],
      ));
  return rows[0];
}

/** The error a call failed with, as it was thrown, also where another program ran it. */
export function errorOf({ output, trouble }: Call): SawhorseError {
  const { code = "core.failed", status = 500, details } = (output ?? {}) as Partial<SawhorseError>;
  return new SawhorseError(code, trouble ?? "It failed.", { status, details });
}
