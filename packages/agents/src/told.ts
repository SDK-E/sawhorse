import { tracingChannel } from "node:diagnostics_channel";
import type { Tokens } from "./money.ts";

/** What whoever measures hears of one call of a model. Never what was asked or answered. */
export interface Told extends Partial<Tokens> {
  model: string;
  /** The agent it thought for. */
  agent: string | undefined;
  /** In dollars, the same number a budget counts. Left out when nobody knows the price. */
  cost?: number | undefined;
  error?: unknown;
}
/** Node's own way of listening in, by name: `tracingChannel("sawhorse:thought")`. As long as nobody does, it costs nothing. */
export const asking = tracingChannel<Told>("sawhorse:thought");

/** Marks an error of a maker: its words may repeat what was asked, so whoever sends errors elsewhere leaves them out. */
export function ofMaker(said: unknown): Error {
  const error = said instanceof Error ? said : new Error(JSON.stringify(said));
  return Object.defineProperty(error, Symbol.for("sawhorse.private"), { value: true });
}
