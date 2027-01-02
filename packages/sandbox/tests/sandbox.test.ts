import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { action, createMachine, type Action, type Machine } from "@sdk-e/sawhorse-core";
import { createFiles } from "@sdk-e/sawhorse-files";
import { storage } from "sawhorse";
import { afterAll, beforeAll, expect, test } from "vitest";
import { runCode, sandbox } from "../src/index.ts";

/** As an agent uses it: for somebody, with files they may have. */
const code = sandbox({ rooms: 1 }) as unknown as Action<any, any>;
let asks: { command: string; files?: string[]; keep?: string[] }[] = [];
const agent = action({
  name: "agent",
  execute: async (_: unknown, { call }) => {
    const given: unknown[] = [];
    for (const [at, one] of asks.entries()) given.push(await call(code, one, `${at}`));
    return given;
  },
}) as Action;
let found = "";
const put = action({
  name: "put",
  execute: async () => (found = (await storage.put("sales.csv", "town,sold\nLyon,3\n")).id),
}) as Action;
const look = action({
  name: "look",
  execute: async (id: string) => (await storage.get(id)).content.text(),
}) as Action;

let machine: Machine;
let files: ReturnType<typeof createFiles>;
const run = async (one: Action, input: unknown = null, who = "ann") => {
  const call = await machine.settled((await machine.start(one, input, { who })).id);
  if (call.status === "failed") throw new Error(call.trouble ?? "");
  return call.output as any;
};
beforeAll(async () => {
  machine = await createMachine({
    database: "memory:",
    find: (name) => [agent, put, look, code, ...files.actions].find((one) => one.name === name),
  });
  files = createFiles({ machine, models: () => [], place: mkdtempSync(join(tmpdir(), "room-")) });
  await machine.apply([agent, put, look, code, ...files.models, ...files.actions]);
  await files.guard();
  machine.work();
  await run(put);
}, 60_000);
afterAll(() => machine.close());

test("an agent works on a file somebody sent, and gives one back", async () => {
  asks = [
    { command: "wc -l < sales.csv", files: [found] },
    { command: "sed s/Lyon/Nice/ sales.csv > new.csv; ls", keep: ["new.csv"] },
  ];
  const [first, second] = await run(agent);
  expect(first).toMatchObject({ output: "2\n", code: 0, isNew: true, files: [] });
  expect(second).toMatchObject({ output: "new.csv\nsales.csv\n", isNew: false });
  const [{ id, address, name }] = second.files;
  expect([name, address]).toEqual(["new.csv", `/api/files/${id}`]);
  expect(await run(look, id)).toContain("Nice,3");
});

test("another answer has a room of its own, and waits while there is no place", async () => {
  asks = [{ command: "echo mine > a.txt; ls" }];
  const both = await Promise.all([run(agent, null, "ann"), run(agent, null, "ben")]);
  expect(both.map(([{ output, isNew }]) => [output, isNew])).toEqual([
    ["a.txt\n", true],
    ["a.txt\n", true],
  ]);
});

test("a file of somebody else stays outside", async () => {
  asks = [{ command: "ls", files: [found] }];
  await expect(run(agent, null, "ben")).rejects.toThrow("There is no such stored-file");
});

test("a program of yours runs one command and the room is gone", async () => {
  const { output, files: out } = await runCode({
    command: "sort names.txt | tee sorted.txt",
    files: { "names.txt": "b\na\n" },
    keep: ["sorted.txt"],
  });
  expect([output, new TextDecoder().decode(out["sorted.txt"])]).toEqual(["a\nb\n", "a\nb\n"]);
});
