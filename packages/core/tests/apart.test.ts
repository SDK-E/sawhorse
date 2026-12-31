import { AsyncLocalStorage } from "node:async_hooks";
import { afterAll, beforeAll, expect, test } from "vitest";
import {
  action,
  createMachine,
  field,
  job,
  listener,
  model,
  start,
  workflow,
  type Machine,
} from "../src/index.ts";
import { startPostgres } from "./postgres.ts";

const did: string[] = [];
/** Which program runs it: both are at work at the same time. */
const program = new AsyncLocalStorage<string>();
const say = (name: string) => void did.push(`${name} in ${program.getStore()}`);

const lamp = model({ name: "lamp", fields: { on: field.boolean() } });
const small = action({ name: "small", execute: () => say("small") });
const heavy = job({
  name: "heavy",
  schedule: "every day at 3:00",
  execute: async (_, { call }) => {
    say("heavy");
    await call(small, {});
  },
});
const days = workflow({ name: "days", execute: () => say("days") });
const press = action({
  name: "press",
  execute: async (_, { call, step }) => {
    say("press");
    await step("begin", () => start(days, {}));
    await call(heavy, null);
    await step("light", () => lamp.create({ on: true }));
  },
});
const heard = listener({ name: "heard", on: lamp.created(), execute: () => say("heard") });
const all = [lamp, small, heavy, days, press, heard];

let server: Awaited<ReturnType<typeof startPostgres>>;
const machines: Machine[] = [];
beforeAll(async () => {
  server = await startPostgres();
}, 60_000);
afterAll(async () => {
  await Promise.all(machines.map((one) => one.close()));
  await server.stop();
});

async function programOf(only: "pages" | "work"): Promise<Machine> {
  const machine = await createMachine({
    database: server.url,
    only,
    find: (name) => {
      const one = all.find((made) => made.name === name && made !== lamp) as typeof small;
      return { ...one, execute: (...given) => program.run(only, () => one.execute(...given)) };
    },
  });
  machines.push(machine);
  await machine.apply(all);
  machine.work();
  return machine;
}

test("what somebody waits for and what happens by itself go apart, each with what it calls", async () => {
  const pages = await programOf("pages");
  const { id } = await pages.start(press, {}, { who: "ana" });
  const { id: night } = await pages.start(heavy, null, { who: null });
  const { id: own } = await pages.start(small, {}, { who: null });
  expect((await pages.settled((await pages.start(small, {}, { who: "ana" })).id)).status).toBe(
    "done",
  );
  await new Promise((go) => setTimeout(go, 1500));
  expect(did.toSorted()).toEqual(["press in pages", "small in pages"]);
  expect((await pages.get(night))?.status).toBe("queued");
  expect((await pages.get(own))?.status).toBe("queued");

  did.length = 0;
  const work = await programOf("work");
  expect(await work.settled(id)).toMatchObject({ status: "done" });
  expect(await work.settled(night)).toMatchObject({ status: "done" });
  expect(await work.settled(own)).toMatchObject({ status: "done" });
  await expect.poll(() => did.includes("heard in work")).toBe(true);
  expect(new Set(did.filter((one) => !one.startsWith("press")))).toEqual(
    new Set(["days in work", "heavy in work", "small in work", "heard in work"]),
  );
  expect(did.filter((one) => one.startsWith("press"))).not.toContain("press in work");
}, 20_000);
