import { createHash, randomBytes } from "node:crypto";
import { SawhorseError, sql } from "sawhorse";
import { COLUMNS } from "./tables.ts";

/** A key as the page of its record shows it. */
export interface RecordKey {
  id: string;
  name: string;
  /** Its first signs, to tell it from another. */
  start: string;
  made: string;
  by: string | null;
  used: string | null;
  until: string | null;
  stopped: string | null;
  ended: string | null;
  /** What it did last, and why that was refused. */
  last?: { name: string; trouble: string | null } | null;
}
/** What it is for, and when it ends by itself. Left out: never. */
export interface NewKey {
  name: string;
  until?: string | undefined;
}
type Ask = <R>(text: string, values: unknown[]) => Promise<R[]>;

export const hashOf = (key: string): string => createHash("sha256").update(key).digest("base64url");
/** What a key looks like: its model, and 256 bits that nobody guesses. */
export const LOOKS = /^[a-z][\w-]*_[\w-]{43}$/;

export async function make(
  ask: Ask,
  model: string,
  id: string,
  { name, until, by = null }: NewKey & { by?: string | null },
): Promise<RecordKey & { key: string }> {
  const secret = randomBytes(32).toString("base64url");
  const key = `${model}_${secret}`;
  const text = `select ${COLUMNS} from record_keys.make($1, $2, $3, $4, $5, $6, $7::timestamptz)`;
  const start = `${model}_${secret.slice(0, 4)}`;
  const [made] = await ask<RecordKey>(text, [model, id, name, hashOf(key), start, by, until]);
  if (made) return { ...made, key };
  const why = `This ${model} has two keys already. End one that isn't needed.`;
  throw new SawhorseError("conflict", why);
}

/** Makes a key in code that runs as the project: for what sets up many devices at once, or a test. What an action gives back is written down, so hand it on and don't return it. */
export const keyFor = async (model: { name: string }, id: string, options: NewKey) =>
  (await make(sql, model.name, id, options)).key;
