// What thinking may cost: put aside before, settled after, and a person who allows more.
import { createMachine, type Action, type Machine } from "@sdk-e/sawhorse-core";
import { afterAll, beforeAll, expect, test } from "vitest";
import { agent, useModels, type AgentOutput } from "../src/index.ts";
import { fakeModel } from "../src/test.ts";

let machine: Machine;
const known = new Map<string, Action>();
const know = <A extends Action>(made: A): A => (known.set(made.name, made), made);
beforeAll(async () => {
  machine = await createMachine({ database: "memory:", find: (name) => known.get(name) });
  machine.work();
  // A fake writes five tokens an answer: one cent each.
  useModels({ prices: { "test/fake": { read: 0, written: 10_000 } } });
});
afterAll(async () => {
  useModels({});
  await machine.close();
});
const begin = async (made: Action, input: object, who = "ana") =>
  (await machine.start(made, { message: "Hi", ...input }, { who })).id;
const ask = async (made: Action, input = {}, who?: string) =>
  machine.settled(await begin(made, input, who));
const costs = async (id: string) =>
  (
    await machine.rows<{ cost: number }>("select cost::float from sawhorse.call where id = $1", [
      id,
    ])
  )[0]!.cost;

test("an answer says what it cost, and a known maker's prices are in the package", async () => {
  const made = know(agent({ name: "plain", model: fakeModel(["Hello."]) }));
  const { id, output } = await ask(made);
  expect((output as AgentOutput).cost).toBeCloseTo(0.05);
  expect(await costs(id)).toBeCloseTo(0.05);
  const { costOf } = await import("../src/money.ts");
  const tokens = { read: 1_000_000, written: 100_000, again: 900_000 };
  expect(await costOf("anthropic/claude-sonnet-5-6", tokens)).toBeCloseTo(0.2 + 1 + 0.09);
  expect(await costOf("anthropic.messages/claude-sonnet-5-6", tokens)).toBeCloseTo(1.29);
});

test("a thought is only as long as the money allows, and none begins without enough", async () => {
  const model = fakeModel(["Hello.", "Hello."]);
  const made = know(agent({ name: "short", model, budget: { answer: "8 USD" } }));
  await ask(made);
  expect(model.calls[0]!.maxOutputTokens).toBe(800);
  const { status, trouble } = await ask(made, { budget: "1 USD" });
  expect([status, trouble]).toEqual(["failed", "This answer would cost more than 1 USD."]);
  expect(model.calls).toHaveLength(1);
});

test("ten at once can't pass the day's limit together; another person has their own", async () => {
  const model = fakeModel(() => "Hello.", { delay: 20 });
  // Room for two at a time, of 4 dollars each.
  const made = know(agent({ name: "many", model, maxTokens: 400, budget: { day: "9 USD" } }));
  const ids = await Promise.all(Array.from({ length: 10 }, () => begin(made, {})));
  const all = await Promise.all(ids.map((id) => machine.settled(id)));
  const done = all.filter(({ status }) => status === "done").length;
  expect(done).toBeGreaterThan(0);
  expect(done).toBeLessThan(10);
  expect(all.find(({ status }) => status === "failed")!.trouble).toBe(
    "many for one person may cost 9 USD a day, and that is used up.",
  );
  expect((await ask(made, {}, "bob")).status).toBe("done");
  // What was put aside and not needed is there again.
  expect((await ask(made)).status).toBe("done");
});

test("whoever may is asked for as much again, once each time, and it goes on", async () => {
  const model = fakeModel(["Hello."]);
  const budget = { answer: "1 USD", ask: true } as const;
  const made = know(agent({ name: "asking", model, maxTokens: 400, budget }));
  const id = await begin(made, {});
  for (let n = 1; n <= 3; n++) {
    await machine.settled(id);
    const [question] = await machine.waiting({ who: "ana" });
    expect(question).toMatchObject({
      name: `asking:budget ${n}`,
      input: { why: "This answer would cost more than 1 USD." },
    });
    await machine.answer(question!.id, true, { who: "ana" });
  }
  await expect.poll(async () => (await machine.get(id))!.status).toBe("done");
  expect(model.calls).toHaveLength(1);
});

test("helpers spend from the same purse, each its part", async () => {
  const helper = know(agent({ name: "help", model: fakeModel(() => "Yes."), maxTokens: 400 }));
  const boss = know(
    agent({
      name: "chief",
      model: fakeModel([
        [
          { tool: "helper", input: { message: "a" } },
          { tool: "helper", input: { message: "b" } },
        ],
        "Done.",
      ]),
      tools: { helper },
      maxTokens: 400,
      budget: { answer: "9 USD" },
    }),
  );
  const { id, output } = await ask(boss);
  const inputs = (await machine.tree(id)).filter(({ name }) => name === "help");
  expect(inputs.map(({ input }) => input)).toMatchObject([
    { budget: "4.45 USD" },
    { budget: "4.45 USD" },
  ]);
  // Ten tokens for the two calls, five for each other thought.
  expect((output as AgentOutput).cost).toBeCloseTo(0.25);
});

test("without a price no budget is believed", async () => {
  const model = fakeModel(["Hello."], { name: "secret" });
  const made = know(agent({ name: "blind", model, budget: { day: "1 USD" } }));
  expect((await ask(made)).trouble).toContain('prices: { "test/secret": { read: 3');
  expect(model.calls).toHaveLength(0);
});
