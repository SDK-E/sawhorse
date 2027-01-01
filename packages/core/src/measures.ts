import { channel, tracingChannel } from "node:diagnostics_channel";
import type { Call } from "./call.ts";

/** What whoever measures hears of a call. Never what was in it, nor for whom. */
export interface Performed extends Pick<Call, "id" | "parent" | "name" | "tries"> {
  kind: string | undefined;
  /** `queued`: once more later. Undefined: it waits, or another program goes on with it. */
  how?: string;
  error?: unknown;
}
/** Node's own way of listening in, by name: `tracingChannel("sawhorse:call")`. As long as nobody does, it costs nothing. */
export const performed = tracingChannel<Performed>("sawhorse:call");
/** Every error nobody was meant to read: `{ error, where }`. */
const errors = channel("sawhorse:error");
export const broke = (error: unknown, where: string): void => errors.publish({ error, where });
