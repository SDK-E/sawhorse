// An agent on the real machine, with models that say what is written down.
import { createMachine, tool, type Action, type Machine } from "@sdk-e/sawhorse-core";
import { afterAll, beforeAll, expect, test } from "vitest";
import { z } from "zod";
import { agent, type AgentOutput } from "../src/index.ts";
import { fakeModel } from "../src/test.ts";

let machine: Machine;
const known = new Map<string, Action>();
const know = <A extends Action>(made: A): A => (known.set(made.name, made), made);
beforeAll(async () => {
  machine = await createMachine({ database: "memory:", find: (name) => known.get(name) });
  machine.work();
});
afterAll(() => machine.close());

const weather = know(
  tool({
    name: "weather",
    description: "The weather in a city",
    inputSchema: z.object({ city: z.string() }),
    execute: ({ city }) => ({ city, degrees: 21 }),
  }),
);
const send = know(
  tool({
    name: "send",
    needsApproval: true,
    inputSchema: z.object({ to: z.string() }),
    execute: ({ to }) => `sent to ${to}`,
  }),
);
const ask = async (made: Action, message: string, threadId?: string) =>
  machine.settled((await machine.start(made, { message, threadId }, { who: "ana" })).id);

test("uses a tool and answers", async () => {
  const model = fakeModel([{ tool: "weather", input: { city: "Rome" } }, "21 degrees in Rome."]);
  const made = know(
    agent({ name: "one", instructions: "Be short.", model, maxTokens: 500, tools: { weather } }),
  );
  const call = await ask(made, "Rome?");
  expect((call.output as AgentOutput).text).toBe("21 degrees in Rome.");
  expect(model.calls.map(({ maxOutputTokens }) => maxOutputTokens)).toEqual([500, 500]);
  expect((await machine.tree(call.id)).map(({ name }) => name)).toEqual([
    "one",
    "one:thought 1",
    "weather",
    "one:thought 2",
  ]);
});

test("who it is may change between two questions", async () => {
  let who = "Be short.";
  const model = fakeModel(["Hello.", "Good day."]);
  const made = know(agent({ name: "changing", instructions: () => who, model }));
  await ask(made, "Hello?");
  who = "Be polite.";
  await ask(made, "Hello?");
  expect(model.calls.map(({ prompt }) => JSON.stringify(prompt[0]))).toEqual([
    expect.stringContaining("Be short."),
    expect.stringContaining("Be polite."),
  ]);
});

test("says no when a person writes more often than the limit", async () => {
  const made = know(agent({ name: "seldom", model: fakeModel(["Hello."]), limit: "1 per hour" }));
  expect((await ask(made, "Hello?")).status).toBe("done");
  await expect(ask(made, "Hello?")).rejects.toThrow("Try again");
});

test("waits for a yes, and never thinks a thought twice", async () => {
  const model = fakeModel([{ tool: "send", input: { to: "Ben" } }, "Done."]);
  const made = know(agent({ name: "two", model, tools: { send } }));
  const { id, status } = await ask(made, "Tell Ben");
  expect(status).toBe("waiting");
  const question = (await machine.tree(id)).find((one) => one.name === "send:ask");
  await machine.answer(question!.id, true, { who: "ana" });
  expect(((await machine.settled(id)).output as AgentOutput).text).toBe("Done.");
  expect(model.calls).toHaveLength(2);
  expect(JSON.stringify(model.calls[1]!.prompt)).toContain("sent to Ben");
});

test("reads a no, a wrong input and a missing tool, and goes on", async () => {
  const model = fakeModel([
    [
      { tool: "send", input: { to: "Ben" } },
      { tool: "nothing", input: {} },
    ],
    "I didn't.",
  ]);
  const made = know(agent({ name: "three", model, tools: { send } }));
  const { id } = await ask(made, "Tell Ben");
  await machine.answer((await machine.tree(id)).find((one) => one.name === "send:ask")!.id, false, {
    who: "ana",
  });
  expect(((await machine.settled(id)).output as AgentOutput).text).toBe("I didn't.");
  expect(JSON.stringify(model.calls[1]!.prompt)).toMatch(/A person said no.*no such tool/);
});

test("remembers a conversation, and only its own", async () => {
  const model = fakeModel(["Hello Ana.", "You are Ana.", "I don't know you."]);
  const made = know(agent({ name: "four", model }));
  await ask(made, "I am Ana", "t1");
  await ask(made, "Who am I?", "t1");
  await ask(made, "Who am I?", "t2");
  expect(JSON.stringify(model.calls[1]!.prompt)).toContain("Hello Ana.");
  expect(JSON.stringify(model.calls[2]!.prompt)).not.toContain("Ana");
});

test("begins without a key: a stand-in picks the tool by your words", async () => {
  const made = know(
    agent({ name: "five", model: "anthropic/claude-sonnet-5-6", tools: { weather } }),
  );
  expect(((await ask(made, "What is the weather in Paris?")).output as AgentOutput).text).toContain(
    "Weather: city Paris, degrees 21.",
  );
  expect(((await ask(made, "Hello")).output as AgentOutput).text).toContain("ANTHROPIC_API_KEY");
});
