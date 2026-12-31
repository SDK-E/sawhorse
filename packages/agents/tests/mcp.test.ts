// The kit's own client against the real addresses of core, once as programs speak today and once as they spoke before.
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { action, createMachine, field, model, type Machine } from "@sdk-e/sawhorse-core";
import { createServer, doable, type Thing } from "@sdk-e/sawhorse-core/http";
import { afterAll, beforeAll, expect, test } from "vitest";
import { z } from "zod";
import { answerMcp } from "../src/mcp.ts";

const plant = model({ name: "plant", fields: { kind: field.text() }, read: "everybody" });
const made = [
  plant,
  action({ name: "add-plant", inputSchema: plant.pick("kind"), execute: plant.create }),
  action({ name: "sell-all", roles: ["admin"], execute: () => "sold" }),
  action({
    name: "order",
    inputSchema: z.object({ n: z.int().max(9) }),
    needsApproval: true,
    execute: ({ n }) => `${n} ordered`,
  }),
];
const things = made.map((one): Thing => ({ kind: one.kind, name: one.name, file: "", made: one }));
let machine: Machine;
let app: ReturnType<typeof createServer>;
beforeAll(async () => {
  machine = await createMachine({ database: "memory:", find: (name) => doable(things, name) });
  await machine.apply(made);
  machine.work();
  app = createServer({
    machine,
    project: () => ({ name: "garden", things, notes: [] }),
    page: () => undefined,
    whoAsks: async () => ({ who: "ana" }),
    mcp: answerMcp,
    dev: false,
  });
}, 60_000);
afterAll(() => machine.close());

const fetch = async (url: string | URL, init?: RequestInit) => app.request(String(url), init);

const eras = [
  ["today", { pin: "2026-07-28" }],
  ["before", "legacy"],
] as const;
test.each(eras)("a program uses it as its person, as they speak %s", async (era, mode) => {
  const client = new Client({ name: "test", version: "1" }, { versionNegotiation: { mode } });
  await client.connect(new StreamableHTTPClientTransport(new URL("http://x/mcp"), { fetch }));
  const say = async (name: string, input: Record<string, unknown>) => {
    const { content, isError } = await client.callTool({ name, arguments: input });
    said = (content as { text: string }[]).map(({ text }) => text);
    return [said[0]!, isError ?? false] as const;
  };
  let said: string[] = [];
  const { tools } = await client.listTools();
  expect(tools.map(({ name }) => name)).toEqual([
    "list-plant",
    "add-plant",
    "order",
    "look-up-call",
  ]);
  await say("add-plant", { kind: `fern ${era}` });
  expect(said[1]).toMatch(/^This was call \d+\.$/);
  expect((await say("list-plant", {}))[0]).toContain(`fern ${era}`);
  expect(said).toHaveLength(1);
  expect(await say("order", { n: 12 })).toEqual([expect.stringContaining("n: "), true]);
  expect((await say("sell-all", {}))[1]).toBe(true);
  const [waits] = await say("order", { n: 2 });
  const id = /"(\d+)"/.exec(waits)![1]!;
  const [question] = await machine.waiting({ who: "ana" });
  await machine.answer(question!.id, true, { who: "ana" });
  await expect.poll(() => say("look-up-call", { id })).toEqual(['"2 ordered"', false]);
  await client.close();
});
