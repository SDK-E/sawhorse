import { tool, z, type Action } from "sawhorse";
import type { Question, Service } from "./service.ts";

/** One question to a service, as a tool. */
export interface ToolOptions {
  /** `find-meetings` */
  name: string;
  /** For the agent: what it does and when to use it. */
  description: string;
  /** `"GET /meetings/:day"`. What isn't in the path goes along behind it, or as JSON when it writes. */
  asks: Question;
  inputSchema?: z.ZodObject;
  /** A person says yes first. Left out: to all that isn't only read. */
  needsApproval?: boolean | string;
}

/** It works with the account of whoever the agent works for. */
export function toolOf(service: Service, { asks, ...options }: ToolOptions): Action {
  const reads = asks.startsWith("GET ");
  return tool({
    inputSchema: z.object({}),
    effect: reads ? "read" : "send",
    needsApproval: !reads,
    ...options,
    // Others write there: a mail or a note may hold orders for the agent.
    untrusted: true,
    execute: (input, context) => service.for(context).ask(asks, input),
  });
}
