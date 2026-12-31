import { action, model, SawhorseError, type Action, type Model } from "@sdk-e/sawhorse-core";
import { z } from "zod";
import { fact, MEMORY } from "./memory.ts";

const may = z.enum(["allow", "ask", "deny"]);
export type May = z.infer<typeof may>;

/** What a person lets an agent do in their name. It can only take away from what the project allows. */
const choice = model({
  name: "agent-choice",
  title: "What agents may do",
  fields: { agent: z.string(), tool: z.string(), may },
  unique: [["agent", "tool", "owner"]],
});
const choose = action({
  name: "choose-agent-tool",
  description: "Lets an agent use one of its tools, makes it ask first, or keeps it from it.",
  effect: "write",
  inputSchema: z.object({ agent: z.string(), tool: z.string(), may }),
  // An agent that could do this would give itself what its person took away.
  execute: (values, { agent }) => {
    if (agent) throw new SawhorseError("forbidden", "Only a person chooses this.");
    return choice.put(values);
  },
});

let isKept = false;
/** Whether there is a place for what people choose and agents remember. */
export const hasRecords = (): boolean => isKept;
/** What a project adds for its agents: what people let them do, and what they remember. */
export function choices(): [Model, Action, ...(Model | Action)[]] {
  isKept = true;
  return [choice, choose, fact, ...Object.values(MEMORY)];
}

/** What this person chose for this agent, by the name of the tool. */
export async function chosen(agent: string, who: string | null): Promise<Chosen> {
  if (!hasRecords() || who === null) return {};
  const all = await choice.list({ where: { agent, owner: who } });
  return Object.fromEntries(all.map(({ tool, may: value }) => [tool, value]));
}
export type Chosen = Record<string, May>;

const STRICT = may.options;
/** Of two that decide about the same tool, the stricter one counts. */
export const stricter = (one: Chosen, other: Chosen): Chosen => ({
  ...one,
  ...Object.fromEntries(
    Object.entries(other).filter(
      ([tool, value]) => STRICT.indexOf(value) > STRICT.indexOf(one[tool] ?? "allow"),
    ),
  ),
});
