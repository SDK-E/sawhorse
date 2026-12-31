// Pictures and papers in a message.
import { createMachine, tool, type Action, type Machine } from "@sdk-e/sawhorse-core";
import { afterAll, beforeAll, expect, test } from "vitest";
import { z } from "zod";
import { agent, useFiles, type AgentOutput, type Model } from "../src/index.ts";
import { fakeModel, type FakeModel } from "../src/test.ts";

let machine: Machine;
const known = new Map<string, Action>();
const know = <A extends Action>(made: A): A => (known.set(made.name, made), made);
const kept: Record<string, [type: string, content: string | Uint8Array<ArrayBuffer>]> = {
  "door.png": ["image/png", new Uint8Array([137, 80, 78, 71])],
  "note.md": ["", "Buy *oak*."],
  "old.doc": ["application/msword", new Uint8Array([255, 254, 0])],
};
beforeAll(async () => {
  machine = await createMachine({ database: "memory:", find: (name) => known.get(name) });
  machine.work();
  useFiles(async (name) => {
    const [type, content] = kept[name]!;
    return { name, type, size: content.length, content: new Response(content) };
  });
});
afterAll(() => machine.close());
const ask = async (made: Action, input: object) =>
  machine.settled((await machine.start(made, input, { who: "ana" })).id);
const readBy = (model: FakeModel, call: number) =>
  model.calls[call]!.prompt.filter(({ role }) => role === "user").flatMap(
    ({ content }) => content as object[],
  );

test("a model sees a picture, reads a text, and hears what it can't see; what leaves is asked about", async () => {
  const model = fakeModel([
    { tool: "send", input: { photo: "door.png" } },
    "Done.",
    "Still a door.",
  ]);
  const send = know(
    tool({
      name: "send-on",
      effect: "send",
      inputSchema: z.object({ photo: z.string() }),
      execute: () => 1,
    }),
  );
  const made = know(agent({ name: "looker", model, tools: { send } }));
  const files = ["door.png", "note.md", "old.doc", "nowhere"];
  const { id } = await ask(made, { message: "Look", threadId: "t", files });
  expect(readBy(model, 0)).toMatchObject([
    { type: "text", text: "Look" },
    { type: "text", text: 'The file "door.png", with the id door.png:' },
    { type: "file", mediaType: "image/png", filename: "door.png" },
    { type: "text", text: expect.stringContaining("Buy *oak*.") },
    { type: "text", text: expect.stringContaining("application/msword, which can't be read here") },
    { type: "text", text: expect.stringContaining("gone") },
  ]);
  const [question] = await machine.waiting({ who: "ana" });
  expect(question!.name).toBe("send-on:stranger");
  await machine.answer(question!.id, true, { who: "ana" });
  const { output } = await machine.settled(id);
  // Kept is only which file it was.
  expect(JSON.stringify((output as AgentOutput).messages[0])).toContain('{"sawhorse":"door.png"}');
  delete kept["door.png"];
  await ask(made, { message: "Again?", threadId: "t" });
  expect(readBy(model, 2).filter(({ type }: any) => type === "file")).toEqual([]);
});

test("the next in the row gets what it can see itself", async () => {
  kept["door.png"] = ["image/png", new Uint8Array([137, 80, 78, 71])];
  const blind = fakeModel(["A name."], { name: "deepseek-v4-pro" });
  const row = [fakeModel([new Error("down")]), { ...blind, provider: "deepseek.chat" }] as Model;
  const made = know(agent({ name: "pair", model: row }));
  const { output } = await ask(made, { message: "Look", files: ["door.png"] });
  expect((output as AgentOutput).text).toBe("A name.");
  expect(readBy(blind, 0).at(-1)).toMatchObject({ text: expect.stringContaining("can't see it") });
});
