import { isDeepStrictEqual } from "node:util";
import type { Agent, AgentInput, AgentOutput } from "@sdk-e/sawhorse-agents";
import type { Action, Call } from "@sdk-e/sawhorse-core";
import { person } from "./person.ts";
import { stage } from "./stage.ts";

/** An answer that was given, all that was done for it, and what was said in the same conversation before it. */
export interface Past {
  call: Call;
  steps: readonly Call[];
  before: readonly Call[];
}
const plain = (value: unknown): unknown => JSON.parse(JSON.stringify(value ?? null));
/** The part of an input that tells two calls apart. The rest, such as a budget, differs each time. */
const asked = ({ kind }: Action, input: unknown): unknown =>
  plain(kind === "agent" ? (input as AgentInput).message : input);

/** Makes a tool give what it gave then, without doing anything. */
function remember(tool: Action, steps: readonly Call[]): void {
  const then = steps.filter(({ name }) => name === tool.name);
  const execute = async (input: unknown): Promise<unknown> => {
    const is = then.findIndex((one) =>
      isDeepStrictEqual(asked(tool, one.input), asked(tool, input)),
    );
    // The last one stays: what is asked once more gets the same.
    const [step] = is >= 0 ? [then[is]!, ...then.splice(is, Number(then.length > 1))] : [];
    if (!step) throw new Error("This wasn't asked then, so nobody knows what it would have given.");
    if (step.trouble) throw new Error(step.trouble);
    return step.output;
  };
  const free = { roles: undefined, limit: undefined, execute };
  for (const [name, value] of Object.entries(free))
    Object.defineProperty(tool, name, { value, configurable: true, enumerable: true });
}

let people = 0;
/** Has the agent answer once more, as it is now. */
export async function again(agent: Agent, { call, steps, before }: Past): Promise<Call> {
  const { machine } = await stage();
  const who = await person(`replay-${++people}@example.com`);
  for (const { id, name, input, output } of before)
    await machine.rows(
      `insert into sawhorse.call (name, key, who, input, output, status, ended) values ($1, $2, $3, $4, $5, 'done', now())`,
      [name, `${who.id}/${id}`, who.id, JSON.stringify(input), JSON.stringify(output)],
    );
  for (const tool of Object.values(agent.tools)) remember(tool, steps);
  Object.defineProperty(agent, "roles", { value: undefined, configurable: true });
  const begun = await who.start(agent, call.input as AgentInput);
  let now: Call = begun;
  while (now.status === "waiting" && (await who.answer(true)) > 0) now = await begun.now();
  return now;
}

/** An answer in a few lines: what it did, and what it said. */
export function told({ output, trouble }: Call): string[] {
  const { messages = [], text = "", cost = 0, model } = (output ?? {}) as Partial<AgentOutput>;
  const did = messages.flatMap(({ role, content }) =>
    role === "assistant" && typeof content !== "string"
      ? content.flatMap((part) =>
          part.type === "tool-call" ? [`${part.toolName} ${JSON.stringify(part.input)}`] : [],
        )
      : [],
  );
  return [...did, trouble ?? text, `(${model ?? "nobody"}, ${cost.toFixed(4)} USD)`];
}
