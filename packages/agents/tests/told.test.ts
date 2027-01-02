// What whoever measures hears of each call of a model: who, how much and how dear, never the words.
import { tracingChannel } from "node:diagnostics_channel";
import { createMachine, type Action, type Machine } from "@sdk-e/sawhorse-core";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { agent, useModels } from "../src/index.ts";
import { fakeModel } from "../src/test.ts";
import type { Told } from "../src/told.ts";

let machine: Machine;
const known = new Map<string, Action>();
const heard: Told[] = [];
const ears = { asyncEnd: (one: unknown) => void heard.push(one as Told) };
beforeAll(async () => {
  machine = await createMachine({ database: "memory:", find: (name) => known.get(name) });
  machine.work();
  tracingChannel("sawhorse:thought").subscribe(ears as never);
});
beforeEach(() => void (heard.length = 0));
afterAll(async () => {
  tracingChannel("sawhorse:thought").unsubscribe(ears as never);
  useModels({});
  await machine.close();
});
const ask = async (model: Parameters<typeof agent>[0]["model"]) => {
  known.set("helper", agent({ name: "helper", model }));
  const input = { message: "My secret is blue" };
  return machine.settled((await machine.start(known.get("helper")!, input, { who: "ana" })).id);
};

test("each thought tells its model, its agent, its tokens and its cost, and no word of it", async () => {
  useModels({ prices: { "test/fake": { read: 0, written: 10_000 } } });
  await ask(fakeModel(["The sky as well."]));
  const [one] = heard;
  expect(heard).toHaveLength(1);
  expect(one).toMatchObject({ model: "test/fake", agent: "helper", written: 5 });
  expect(one!.cost).toBeCloseTo(0.05);
  expect(JSON.stringify(heard)).not.toMatch(/secret|sky/);
});

test("where nobody knows the price there is no cost, and the answer is there all the same", async () => {
  useModels({});
  const { output } = await ask(fakeModel(["Hello."]));
  expect(output).toMatchObject({ text: "Hello.", cost: 0 });
  expect(heard[0]).toMatchObject({ written: 5 });
  expect(heard[0]!.cost).toBeUndefined();
});

test("a maker that fails is told too, and its words are marked as private", async () => {
  const broken = fakeModel(() => {
    throw new Error("Bad prompt: My secret is blue");
  });
  expect((await ask(broken)).status).toBe("failed");
  const { error } = heard.at(-1)!;
  expect(Reflect.get(error as Error, Symbol.for("sawhorse.private"))).toBe(true);
});
