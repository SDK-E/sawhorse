import { afterAll, beforeAll, expect, test } from "vitest";
import { z } from "zod";
import {
  action,
  type Action,
  type Context,
  createMachine,
  ensureLimit,
  lock,
  sql,
  start,
  type Machine,
} from "../src/index.ts";
import { startPostgres } from "./postgres.ts";

/** Too often, twice the same, and two at once. */
let work: (input: string, context: Context) => Promise<unknown> = async () => undefined;
const anything = action({
  name: "anything",
  execute: (input: string, context) => work(input, context),
});
const said: string[] = [];
const remind = action({
  name: "remind",
  inputSchema: z.string(),
  execute: (input) => void said.push(input),
});
const known: Action[] = [anything, remind];
let machine: Machine;
let stop: () => unknown;
const run = async (input = "", who: string | null = "ana") =>
  machine.settled((await machine.start(anything, input, { who })).id);

beforeAll(async () => {
  const place = await startPostgres();
  stop = place.stop;
  machine = await createMachine({
    database: place.url,
    find: (name) => known.find((one) => one.name === name),
  });
  await machine.apply([]);
  machine.work();
}, 60_000);
afterAll(async () => {
  await machine.close();
  await stop();
});

test("a limit in code counts by its own name, whoever asks, and also what failed", async () => {
  work = async (phone) => {
    await ensureLimit(`code for ${phone}`, "2 per hour");
    throw new Error("The text didn’t go out.");
  };
  expect((await run("1", "ana")).trouble).toContain("didn’t go out");
  expect((await run("1", "ben")).trouble).toContain("didn’t go out");
  expect((await run("1", "eve")).trouble).toContain("No more than 2 per hour");
  expect((await run("2", "eve")).trouble).toContain("didn’t go out");
  // With the database open already, it's the same.
  work = async () => {
    await sql("select 1");
    await ensureLimit("open", "1 per day");
    throw new Error("No.");
  };
  expect((await run()).trouble).toContain("No.");
  expect((await run()).trouble).toContain("No more than 1 per day");
  work = async () => ensureLimit("x", "often" as never);
  expect((await run()).trouble).toContain('"often" is no limit');
});

test("an action that pauses and goes on counts once", async () => {
  work = async (_, context) => {
    await ensureLimit("patient", "1 per day");
    await context.sleep("a moment", 300);
    return "done";
  };
  expect((await run()).output).toBe("done");
  expect((await run()).trouble).toContain("No more than 1 per day");
});

test("what has a key begins once, whoever says it again", async () => {
  work = async (key) => start(remind, key, { key });
  const first = (await run("bed 7", "ana")).output;
  expect((await run("bed 7", "ben")).output).toBe(first);
  expect((await run("bed 8", "ben")).output).not.toBe(first);
  work = async () => start(remind, "later", { key: "later", at: "2099-01-01T00:00:00Z" });
  await run();
  work = async () => start(remind, "as before", new Date());
  await machine.settled((await run()).output as string);
  await machine.settled(first as string);
  expect(said.toSorted()).toEqual(["as before", "bed 7", "bed 8"]);
});

test("of two that want the same lock, the second waits for the first to end", async () => {
  const order: string[] = [];
  work = async (name) => {
    await lock(name.slice(0, 5));
    order.push(`${name} in`);
    await sql("select pg_sleep(0.3)");
    order.push(`${name} out`);
  };
  await Promise.all([run("seats 1"), run("seats 2")]);
  expect(order[0]!.replace(" in", " out")).toBe(order[1]);
  expect(order[2]!.replace(" in", " out")).toBe(order[3]);
});

test("many at once that hold the database and count don’t wait for each other", async () => {
  work = async () => {
    await sql("select pg_sleep(0.2)");
    await ensureLimit("crowd", "100 per day");
  };
  const all = await Promise.all(Array.from({ length: 30 }, () => run()));
  expect(all.filter((call) => call.status !== "done")).toEqual([]);
}, 15_000);

test("whoever is called knows the call that asked for it", async () => {
  const child = action({ name: "child", execute: (_: unknown, { parent }) => parent });
  known.push(child);
  work = async (_, context) => [context.parent, context.id, await context.call(child, null)];
  const [above, id, told] = (await run()).output as unknown[];
  expect(above).toBeNull();
  expect(told).toBe(id);
});
