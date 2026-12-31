// Agents that work for one another, what changes from one thought to the next, and skills.
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createMachine, tool, type Action, type Machine } from "@sdk-e/sawhorse-core";
import { afterAll, beforeAll, expect, test } from "vitest";
import { agent, skills, type AgentOutput } from "../src/index.ts";
import { fakeModel, type FakeModel } from "../src/test.ts";

let machine: Machine;
const known = new Map<string, Action>();
const know = <A extends Action>(made: A): A => (known.set(made.name, made), made);
beforeAll(async () => {
  machine = await createMachine({ database: "memory:", find: (name) => known.get(name) });
  machine.work();
});
afterAll(() => machine.close());
const ask = async (made: Action, input: object) => {
  const { output, trouble } = await machine.settled(
    (await machine.start(made, input, { who: "ana" })).id,
  );
  if (trouble) throw new Error(trouble);
  return output as AgentOutput;
};
const prompt = (model: FakeModel, at: number) => JSON.stringify(model.calls[at]!.prompt);

test("a helper goes on from before when it is asked to, and its answer can be the answer", async () => {
  const sales = fakeModel(["Two boats are free.", "The red one.", "Which boat?"]);
  const front = fakeModel([
    { tool: "sales", input: { message: "Which boats are free?", answers: true } },
    { tool: "sales", input: { message: "Which is bigger?", again: true, answers: true } },
    { tool: "sales", input: { message: "Book it" } },
    "It asks which one.",
  ]);
  const helper = know(agent({ name: "sales", model: sales }));
  const desk = know(agent({ name: "desk", model: front, tools: { sales: helper } }));
  const first = await ask(desk, { message: "Boats?", threadId: "t" });
  expect(first.text).toBe("Two boats are free.");
  expect(first.messages.at(-1)).toEqual({ role: "assistant", content: "Two boats are free." });
  expect((await ask(desk, { message: "Bigger?", threadId: "t" })).text).toBe("The red one.");
  expect(prompt(sales, 1)).toContain("Two boats are free.");
  expect(prompt(front, 1)).toContain("Two boats are free.");
  expect((await ask(desk, { message: "Book", threadId: "t" })).text).toBe("It asks which one.");
  expect(prompt(sales, 2)).not.toContain("boats are free");
});

test("before a thought its model, its words and its tools can change, and what is hidden isn't done", async () => {
  let sent = 0;
  const send = know(tool({ name: "send", effect: "send", execute: () => void (sent += 1) }));
  const look = know(tool({ name: "look", effect: "read", execute: () => "Rain." }));
  const strong = fakeModel([{ tool: "send", input: {} }]);
  const small = fakeModel(["It rains."]);
  const made = know(
    agent({
      name: "careful",
      instructions: "Be kind.",
      model: strong,
      tools: { send, look },
      before: ({ thought, messages }) =>
        thought === 1
          ? { tools: ["look"], instructions: "Only look." }
          : { model: messages.length > 1 ? small : strong },
    }),
  );
  expect((await ask(made, { message: "Tell all" })).text).toBe("It rains.");
  expect(sent).toBe(0);
  expect(strong.calls[0]!.tools!.map(({ name }) => name)).toEqual(["look"]);
  expect(prompt(strong, 0)).toContain("Only look.");
  expect(prompt(small, 0)).toContain("There is no such tool. There are: look.");
  expect(prompt(small, 0)).toContain("Be kind.");
});

const read = (skill: string, file?: string) => ({ tool: "readSkill", input: { skill, file } });
test("it sees which skills there are, reads one, and nothing beside them", async () => {
  const folder = mkdtempSync("/tmp/skills-");
  mkdirSync(join(folder, "refunds"));
  mkdirSync(join(folder, "refunds-old"));
  writeFileSync(join(folder, "secret.txt"), "hunter2");
  writeFileSync(join(folder, "refunds-old/a.md"), "hunter2");
  writeFileSync(join(folder, "refunds/letter.md"), "Dear …");
  writeFileSync(
    join(folder, "refunds/SKILL.md"),
    "---\nname: refunds\ndescription: >-\n  When somebody\n  wants money back.\n---\nWrite as in letter.md.",
  );
  const model = fakeModel([
    read("refunds"),
    [
      read("refunds", "letter.md"),
      read("refunds", "../secret.txt"),
      read("refunds", "../refunds-old/a.md"),
      read("..", "secret.txt"),
      read("refunds", join(folder, "secret.txt")),
    ],
    "Done.",
  ]);
  const made = know(
    agent({
      name: "teller",
      model,
      tools: { readSkill: know(skills({ name: "read-skill", folder })) },
    }),
  );
  await ask(made, { message: "Money back" });
  const [shown] = model.calls[0]!.tools as { description: string }[];
  expect(shown!.description).toContain("- refunds: When somebody wants money back.");
  expect(shown!.description).not.toContain("refunds-old");
  expect(prompt(model, 1)).toContain("Write as in letter.md.");
  expect(prompt(model, 2)).toContain("Dear …");
  expect(prompt(model, 2)).not.toContain("hunter2");
});
