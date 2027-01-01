import { subscribe, tracingChannel, unsubscribe } from "node:diagnostics_channel";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { createServer } from "../src/http.ts";
import { action, createMachine, job, type Action, type Machine } from "../src/index.ts";
import { startPostgres } from "./postgres.ts";

const all: Action[] = [
  action({ name: "greet", execute: async (_, { call }) => call(all[1] as Action, {}) }),
  action({ name: "fetch-name", execute: () => "Ana" }),
  action({
    name: "break",
    execute: () => {
      throw new Error("the secret of the house");
    },
  }),
  job({ name: "nightly", schedule: "0 3 * * *", execute: () => undefined }),
];
let machine: Machine;
let stop: () => Promise<void>;
beforeAll(async () => {
  const postgres = await startPostgres();
  machine = await createMachine({
    database: postgres.url,
    find: (name) => all.find((one) => one.name === name),
    say: () => "no luck",
  });
  machine.work();
  stop = async () => {
    await machine.close();
    await postgres.stop();
  };
});
afterAll(() => stop());

/** Hears what Node's own channels say while this runs, until so many calls are over. */
async function heard(many: number, work: () => Promise<unknown>) {
  const begun: object[] = [];
  const over: object[] = [];
  const channel = tracingChannel("sawhorse:call");
  const ears = {
    start: (one: unknown) => void begun.push({ ...(one as object) }),
    end: () => undefined,
    asyncStart: () => undefined,
    asyncEnd: (one: unknown) => void over.push({ ...(one as object) }),
    error: () => undefined,
  };
  channel.subscribe(ears);
  await work();
  await expect.poll(() => over.length).toBe(many);
  channel.unsubscribe(ears);
  return { begun, over };
}

test("whoever measures hears each call begin and end, by its name and never by what was in it", async () => {
  const { begun, over } = await heard(3, async () => {
    const { id } = await machine.start(all[0] as Action, { secret: 1 }, { who: "ana" });
    await machine.settled(id);
  });
  const greet = { name: "greet", kind: "action", parent: null, tries: 1 };
  expect(begun[0]).toMatchObject(greet);
  expect(JSON.stringify(begun)).not.toMatch(/secret|ana/);
  const inner = { name: "fetch-name", how: "done", parent: (begun[0] as { id: string }).id };
  expect(over).toContainEqual(expect.objectContaining(inner));
  expect(over).toContainEqual(expect.objectContaining({ ...greet, how: "done" }));
});

test("of a call that failed it hears the error itself", async () => {
  const { over } = await heard(1, async () => {
    const { id } = await machine.start(all[2] as Action, {}, { who: "ana" });
    await machine.settled(id);
  });
  expect(over).toMatchObject([{ name: "break", how: "failed" }]);
  expect(String((over[0] as { error: Error }).error)).toContain("the secret of the house");
});

test("an address that breaks is told too", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const told: unknown[] = [];
  const hear = (one: unknown) => void told.push(one);
  subscribe("sawhorse:error", hear);
  const app = createServer({
    machine,
    dev: false,
    whoAsks: async () => ({ who: "ana" }),
    project: () => ({ name: "x", things: [], notes: [] }),
    page: () => async () => {
      throw new Error("no page today");
    },
  });
  expect((await app.request("/orders")).status).toBe(500);
  unsubscribe("sawhorse:error", hear);
  expect(told).toMatchObject([{ where: "GET /orders", error: { message: "no page today" } }]);
});
