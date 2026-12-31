// Models in a row, answers in a form, helpers.
import { createServer } from "node:http";
import { createMachine, tool, type Action, type Machine } from "@sdk-e/sawhorse-core";
import { afterAll, beforeAll, expect, expectTypeOf, test } from "vitest";
import { z } from "zod";
import {
  agent,
  missingKeys,
  packagesOf,
  useModels,
  type AgentOutput,
  type Model,
} from "../src/index.ts";
import { fakeModel, type FakeModel } from "../src/test.ts";

let machine: Machine;
const known = new Map<string, Action>();
const know = <A extends Action>(made: A): A => (known.set(made.name, made), made);
beforeAll(async () => {
  machine = await createMachine({ database: "memory:", find: (name) => known.get(name) });
  machine.work();
});
afterAll(() => machine.close());
const ask = async (made: Action, message: string, threadId?: string) =>
  machine.settled((await machine.start(made, { message, threadId }, { who: "ana" })).id);

const look = know(
  tool({
    name: "look",
    inputSchema: z.object({ at: z.string() }),
    execute: ({ at }) => `saw ${at}`,
  }),
);
/** The same model under another maker's roof. */
const from = (provider: string, model: FakeModel) => ({ ...model, provider }) as Model & object;

test("the first fails half way: the next goes on, with what was done and in words it can read", async () => {
  const first = fakeModel([{ tool: "look", input: { at: "door" } }, new Error("overloaded")]);
  const second = fakeModel(["A door."]);
  const made = know(
    agent({
      name: "row",
      model: [from("one", first), from("two", second)] as Model,
      tools: { look },
    }),
  );
  const { id, output } = await ask(made, "What is there?");
  expect(output).toMatchObject({ text: "A door.", model: "two/fake" });
  const prompt = second.calls[0]!.prompt;
  const { toolCallId } = (prompt[1]!.content as { toolCallId: string }[])[0]!;
  expect(toolCallId).toMatch(/^[a-z0-9]{9}$/);
  expect(prompt[2]!.content).toMatchObject([{ toolCallId, output: { value: "saw door" } }]);
  const thoughts = (await machine.tree(id)).filter(({ name }) => name.includes("thought"));
  expect(thoughts[1]!.output).toMatchObject({ failed: ["one/fake: overloaded"] });
  // The one that is down is asked last for a while.
  expect((await ask(made, "And now?")).status).toBe("failed");
  expect([first.calls.length, second.calls.length]).toEqual([3, 2]);
});

test("names stand for models, and a maker may be an address of one's own", async () => {
  const heard: string[] = [];
  const server = createServer(async (request, response) => {
    const body = JSON.parse(Buffer.concat(await request.toArray()).toString());
    heard.push(`${request.url} ${body.model}`);
    const say = (delta: object, finish_reason: string | null = null) =>
      response.write(
        `data: ${JSON.stringify({ id: "1", choices: [{ index: 0, delta, finish_reason }] })}\n\n`,
      );
    response.setHeader("content-type", "text/event-stream");
    say({ role: "assistant", content: "Home-made." });
    say({}, "stop");
    response.end("data: [DONE]\n\n");
  });
  await new Promise<void>((go) => server.listen(0, "127.0.0.1", go));
  const { port } = server.address() as { port: number };
  useModels({
    models: { smart: ["anthropic/claude-sonnet-5-6", "quick"], quick: "local/qwen" },
    makers: { local: `http://127.0.0.1:${port}/v1` },
  });
  expect(packagesOf("smart")).toEqual({
    anthropic: "@ai-sdk/anthropic",
    local: "@ai-sdk/openai-compatible",
  });
  expect(missingKeys("smart")).toEqual(["ANTHROPIC_API_KEY"]);
  const made = know(agent({ name: "named", model: "smart" }));
  expect((await ask(made, "Hello")).output).toMatchObject({
    text: "Home-made.",
    model: "local/qwen",
  });
  expect(heard).toEqual(["/v1/chat/completions qwen"]);
  expect(() => packagesOf("clever")).toThrow("smart, quick");
  useModels({});
  server.close();
});

test("an answer in a form: what doesn't fit goes back, and then what the project says", async () => {
  const model = fakeModel([
    "returns, I'd say",
    { output: { team: "moon" } },
    { output: { team: "jobs" } },
    { output: { team: "returns" } },
  ]);
  const sorter = know(
    agent({
      name: "sorter",
      model,
      steps: 5,
      output: z.object({ team: z.enum(["returns", "jobs"]) }),
      check: ({ team }) => team === "jobs" && "We hire nobody.",
    }),
  );
  expectTypeOf(sorter.execute).returns.resolves.toEqualTypeOf<
    AgentOutput<{ team: "returns" | "jobs" }>
  >();
  // Three times wrong is enough.
  expect(await ask(sorter, "Broken")).toMatchObject({
    status: "failed",
    trouble: expect.stringContaining("We hire nobody."),
  });
  expect(((await ask(sorter, "Broken")).output as AgentOutput).output).toEqual({ team: "returns" });
  const told = JSON.stringify(model.calls[2]!.prompt);
  expect(told).toContain("That is no JSON.");
  expect(told).toContain("team: Choose one of: returns, jobs.");
  expect(model.calls[0]!.responseFormat).toMatchObject({ type: "json" });
});

test("the stand-in fills in a form as well", async () => {
  const made = know(
    agent({ name: "form", output: z.object({ size: z.number(), team: z.enum(["a", "blue"]) }) }),
  );
  expect(((await ask(made, "The blue one, 4")).output as AgentOutput).output).toEqual({
    size: 4,
    team: "blue",
  });
});

test("a helper gives its answer, and nothing of how it came to it", async () => {
  const helper = know(
    agent({ name: "helper", description: "Knows doors", model: fakeModel(["Oak."]) }),
  );
  const model = fakeModel([{ tool: "helper", input: { message: "Which wood?" } }, "It is oak."]);
  const made = know(agent({ name: "boss", model, tools: { helper } }));
  await ask(made, "The door?");
  expect(model.calls[1]!.prompt.at(-1)!.content).toMatchObject([
    { output: { type: "json", value: "Oak." } },
  ]);
  expect(model.calls[0]!.tools![0]).toMatchObject({ inputSchema: { required: ["message"] } });
  expect(JSON.stringify(model.calls[0]!.tools)).not.toContain("threadId");
});
