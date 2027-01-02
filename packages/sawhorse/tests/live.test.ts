import { action, createMachine, SawhorseError, type Machine } from "@sdk-e/sawhorse-core";
import { doable } from "@sdk-e/sawhorse-core/http";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { z } from "zod";
import { titleOf } from "../src/commands/new.ts";
import { slugOf } from "../src/commands/ship.ts";
import { live } from "../src/live.ts";
import { startPostgres } from "./postgres.ts";

const greet = action({
  name: "greet",
  inputSchema: z.object({ name: z.string().default("you") }),
  execute: ({ name }, { who }) => `Hello ${name}, says ${who ?? "the project"}`,
});
const fail = action({
  name: "fail",
  execute: () => {
    throw new Error("The mail server didn't answer");
  },
});
const refuse = action({
  name: "refuse",
  execute: () => {
    throw new SawhorseError("conflict", "That time is taken");
  },
});
const things = [greet, fail, refuse].map((made) => ({ name: made.name, made })) as never;

let postgres: Awaited<ReturnType<typeof startPostgres>>;
let running: Machine;
let said: string[];
beforeAll(async () => {
  postgres = await startPostgres();
  running = await createMachine({ database: postgres.url, find: (name) => doable(things, name) });
  running.work();
});
afterAll(async () => {
  await running?.close();
  await postgres?.stop();
});
beforeEach(() => {
  said = [];
  vi.spyOn(console, "log").mockImplementation((line: string) => void said.push(line));
});
const ask = (...words: string[]) => live(postgres.url, things, "Europe/Paris", words);

test("a project that runs does one thing now, asked from outside, and it is told what came out", async () => {
  expect(await ask("run", "greet", '{ "name": "Ana" }')).toBe(0);
  expect(said.at(-1)).toBe('  ✓ "Hello Ana, says the project"');
  expect(await ask("run", "greet")).toBe(0);
  expect(await ask("run", "fail")).toBe(1);
  expect(said.at(-1)).toContain("✗ The mail server didn't answer");
  await expect(ask("run", "grete")).rejects.toThrow("nothing called grete");
});

test("it says what comes next, each thing once, and what went wrong", async () => {
  await running.start(greet, {}, { who: null, due: new Date("2099-07-01T06:00:00Z") } as never);
  await running.start(greet, {}, { who: null, due: new Date("2099-07-02T06:00:00Z") } as never);
  for (const one of [fail, refuse])
    await running.settled((await running.start(one, {}, { who: "ana" })).id);
  expect(await ask()).toBe(0);
  const all = said.join("\n");
  expect(all).toMatch(/comes next, Europe\/Paris\n {4}1 Jul 2099, 08:00 {2}greet and 1 more\n/);
  expect(all.match(/fail: /g)).toHaveLength(2);
  expect(all).not.toContain("taken");
  expect(all).toMatch(
    /last 7 days, Europe\/Paris\n {4}.* {2}fail: The mail server didn't answer \(call /,
  );
});

test("people read the name of a project, and its server a name it can take", () => {
  expect(["music-room", "mon_café.v2", "---"].map(titleOf)).toEqual([
    "Music room",
    "Mon café v2",
    "My project",
  ]);
  expect(slugOf("/work/music-room", "Music room")).toBe("music-room");
  expect(slugOf("/work/shop", "Café!")).toBe("caf");
  expect(slugOf("/work/music-room", "音楽")).toBe("music-room");
});

test("French texts have French signs, and no language lacks a sentence or what stands in it", async () => {
  const all = await Promise.all(
    ["fr", "es", "de", "ar"].map(async (name) => (await import(`../words/${name}.json`)).default),
  );
  const keys = Object.keys(all[0]).toSorted();
  for (const words of all) {
    expect(Object.keys(words).toSorted()).toEqual(keys);
    for (const [from, to] of Object.entries<string>(words))
      for (const filled of to.match(/\{\d\}/g) ?? []) expect(from).toContain(filled);
  }
  expect(Object.values<string>(all[0]).filter((text) => /'| [?!:;»]|« /.test(text))).toEqual([]);
});
