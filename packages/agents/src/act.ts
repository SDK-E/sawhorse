import type { Action, Context } from "@sdk-e/sawhorse-core";
import type { AgentOutput } from "./agent.ts";
import type { Chosen } from "./choice.ts";
import { marked } from "./mark.ts";
import type { Dollars } from "./money.ts";
import type { Thought } from "./think.ts";

/** What a model says to a helper besides the message. */
type ForHelper = { again?: boolean; answers?: boolean };
interface Hands {
  /** The conversation. */
  threadId: string | undefined;
  tools: Record<string, Action>;
  context: Context;
  /** Which thought asks. */
  thought: number;
  /** Strangers wrote some of what it read. */
  isStrange: boolean;
  /** What each of so many helpers may spend. */
  share: (helpers: number) => Promise<Dollars | undefined>;
}

/** Does what the model asked for, side by side. A failure is an answer too: the model reads it and goes on. `passed`: what a helper said goes to the person as it is. */
export async function act({ calls, may = {} }: Thought, hands: Hands) {
  const { context, thought, isStrange, threadId } = hands;
  const helpers = calls.filter(({ toolName }) => hands.tools[toolName]?.kind === "agent").length;
  const budget = helpers > 0 ? await hands.share(helpers) : undefined;
  const forHelper = (input: ForHelper) => ({
    ...input,
    threadId,
    fresh: !input.again,
    ...(isStrange && { untrusted: true }),
    ...(budget && { budget }),
  });
  // A model can name one it wasn't shown.
  const tools = Object.fromEntries(
    Object.entries(hands.tools).filter(([name]) => may[name] !== "deny"),
  );
  const mine = calls.map(({ toolName, input }, at) => ({
    action: tools[toolName]!,
    input: tools[toolName]?.kind === "agent" ? forHelper(input as ForHelper) : input,
    // Not the number the model gave it: some makers begin again at each thought.
    key: `${thought}.${at}`,
    ask: why(tools[toolName], may[toolName], isStrange && { input, answer: context.id }),
  }));
  const real = mine.filter(({ action }) => action);
  const results = await context.calls(real);
  let isNews = false;
  const content = calls.map(({ toolCallId, toolName }, at) => {
    const tool = tools[toolName];
    const result = tool
      ? results[real.indexOf(mine[at]!)]
      : new Error(`There is no such tool. There are: ${Object.keys(tools).join(", ")}.`);
    const isHelper = tool?.kind === "agent" && !(result instanceof Error);
    isNews ||= tool?.untrusted === true || (isHelper && (result as AgentOutput).untrusted === true);
    const output =
      result instanceof Error
        ? { type: "error-text" as const, value: result.message }
        : { type: "json" as const, value: (answerOf(tool!, result) ?? null) as never };
    return { type: "tool-result" as const, toolCallId, toolName, output };
  });
  return {
    done: marked({ role: "tool" as const, content }, isNews),
    passed: passedOn(mine, results[0]),
  };
}

const passedOn = (all: { action?: Action; input: unknown }[], result: unknown) =>
  all.length === 1 && all[0]!.action?.kind === "agent" && (all[0]!.input as ForHelper).answers
    ? (result as Partial<AgentOutput>).text
    : undefined;

/** Why a person is asked first. After what strangers wrote: for all that leaves, and for what doesn't say what it does. */
function why(
  tool: Action | undefined,
  may: Chosen[string] | undefined,
  strange: false | { input: unknown; answer: string },
): "stranger" | "ask" | undefined {
  if (strange && tool?.kind !== "agent") {
    const { input, answer } = strange;
    if (tool?.leaves?.(input, answer) ?? (tool?.effect ?? "send") === "send") return "stranger";
  }
  return may === "ask" ? "ask" : undefined;
}

/** What others hear of a result: of an agent only its answer, not all it thought on the way. */
export function answerOf(made: Action, result: unknown): unknown {
  if (made.kind !== "agent") return result;
  const { text, output } = result as { text: string; output?: unknown };
  return output ?? text;
}
