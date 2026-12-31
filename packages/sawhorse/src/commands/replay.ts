import { SawhorseError, type Call } from "@sdk-e/sawhorse-core";
import type { AgentInput } from "@sdk-e/sawhorse-agents";
import type { Past } from "../develop/replay.ts";
import { dim } from "../terminal.ts";
import { withProject } from "./ask.ts";
import { withAgents, type EvalOptions } from "./eval.ts";

/** Has an agent answer once more what it was asked, as it is now, and shows both. No tool does anything: each gives what it gave then. */
export async function replay(
  root: string,
  id: string | undefined,
  { times, model }: EvalOptions,
): Promise<number> {
  const { call, steps, before } = await pastOf(root, id);
  return withAgents(root, model, async (agents) => {
    const agent = agents.find(({ name }) => name === call.name);
    if (!agent) throw new SawhorseError("not_found", `There is no agent called ${call.name}.`);
    const { again, told } = await import("../develop/replay.ts");
    console.log(`  ${call.name}: ${(call.input as AgentInput).message}`);
    const show = (when: string, one: Call) =>
      console.log(`\n  ${dim(when)}\n${told(one).join("\n").replaceAll(/^/gm, "    ")}`);
    show("then", call);
    for (let n = 0; n < times; n++) show("now", await again(agent, { call, steps, before }));
    return 0;
  });
}

const isAnswer = ({ output }: Call) => !!(output as { messages?: unknown } | null)?.messages;
/** The answer with this number, or the last one. */
async function pastOf(root: string, id: string | undefined): Promise<Past> {
  let past: Past | undefined;
  await withProject(root, async (ask) => {
    const { calls } = await ask<{ calls: Call[] }>("/_dev/all");
    const last = id ?? calls.find(isAnswer)?.id;
    const [call, ...steps] = last ? await ask<Call[]>(`/_dev/calls/${last}`) : [];
    if (!call)
      throw new SawhorseError(
        "not_found",
        "There is no such answer. The window at /_dev shows the numbers.",
      );
    const { threadId } = call.input as AgentInput;
    const before = calls.filter(
      (one) =>
        threadId &&
        isAnswer(one) &&
        one.name === call.name &&
        (one.input as AgentInput).threadId === threadId &&
        Number(one.id) < Number(call.id),
    );
    past = {
      call,
      steps: steps.filter(({ parent }) => parent === call.id),
      before: before.toReversed(),
    };
    return 0;
  });
  return past!;
}
