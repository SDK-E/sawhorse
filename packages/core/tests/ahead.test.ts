import { setTimeout as wait } from "node:timers/promises";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { action, createMachine, job, sql, type Action, type Machine } from "../src/index.ts";
import { startPostgres } from "./postgres.ts";

let database: Awaited<ReturnType<typeof startPostgres>>;
const open: Machine[] = [];
beforeAll(async () => void (database = await startPostgres()), 60_000);
afterAll(async () => {
  await Promise.all(open.map((one) => one.close()));
  await database.stop();
});

let atOnce = 0;
let most = 0;
const deliver = action({
  name: "deliver",
  execute: async () => {
    most = Math.max(most, ++atOnce);
    await sql("select pg_sleep(0.05)");
    atOnce--;
  },
});
const look = action({ name: "look", execute: async () => (await sql("select 1 as n"))[0] });
const press = action({
  name: "press",
  execute: async (_: null, context) => context.call(look, null),
});
const nightly = job({ name: "nightly", schedule: "0 3 * * *", execute: () => {} });
const all: Record<string, Action> = { deliver, look, press, nightly } as never;
const start = async (only?: "pages" | "work") => {
  const machine = await createMachine({ database: database.url, find: (name) => all[name], only });
  open.push(machine);
  await machine.apply(Object.values(all));
  return machine;
};
const fill = (machine: Machine, many: number, who: string | null) =>
  machine.rows(
    "select count(sawhorse.note('deliver', gen_random_uuid()::text, null, $2)) from generate_series(1, $1) n",
    [many, who],
  );
/** How long somebody waits for what they pressed, and for what that calls. */
async function pressed(machine: Machine): Promise<number> {
  const begun = Date.now();
  const { id } = await machine.start(press, null, { who: "ana" });
  expect(await machine.settled(id)).toMatchObject({ status: "done", output: { n: 1 } });
  return Date.now() - begun;
}

test("what somebody waits for goes before thousands of calls nobody waits for", async () => {
  const machine = await start();
  await fill(machine, 5000, "bo");
  const stop = machine.work();
  await wait(300);
  for (let time = 0; time < 3; time++) expect(await pressed(machine)).toBeLessThan(1000);
  expect(most, "places for what nobody waits for").toBe(10);
  await stop();
}, 30_000);

test("also where a program does only what somebody waits for, and another one does the rest with all its places", async () => {
  const pages = await start("pages");
  await pages.rows("delete from sawhorse.call");
  await fill(pages, 5000, null);
  const stops = [pages.work()];
  await wait(300);
  expect(await pressed(pages)).toBeLessThan(1000);
  most = 0;
  stops.push((await start("work")).work());
  await vi.waitFor(() => expect(most).toBe(20), 5000);
  await Promise.all(stops.map((stop) => stop()));
}, 30_000);

test("agents that think keep nobody from a place", async () => {
  let thinking = 0;
  const { promise: answer, resolve: answered } = Promise.withResolvers<void>();
  const thinks = {
    ...action({ name: "thinks", execute: () => (thinking++, answer) }),
    kind: "agent",
  } as const;
  const save = action({ name: "save", execute: () => "done" });
  const machine = await createMachine({
    database: "file:",
    size: 2,
    find: (name) => [thinks, save].find((one) => one.name === name),
  });
  const own = await machine.start(thinks, {}, { who: null });
  for (const who of ["ana", "ben", "cleo", "dan", "eva"]) await machine.start(thinks, {}, { who });
  machine.work();
  await vi.waitFor(() => expect(thinking).toBeGreaterThan(4));
  const { id } = await machine.start(save, {}, { who: "fay" });
  expect(await machine.settled(id)).toMatchObject({ status: "done" });
  answered();
  await machine.settled(own.id);
  await machine.close();
});
