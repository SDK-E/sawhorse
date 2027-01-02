import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { action, createMachine, job, sql, type Action, type Machine } from "../src/index.ts";
import { startPostgres } from "./postgres.ts";

let database: Awaited<ReturnType<typeof startPostgres>>;
let machine: Machine;
const sleep = () => sql<{ it: string }>("select 'done' as it from pg_sleep(0.6)");
const report = action({
  name: "report",
  description: "Adds up",
  execute: async () => (await sleep())[0]!.it,
});
const nightly = job({
  name: "nightly",
  schedule: "every day at 3:00",
  execute: async () => (await sleep())[0]!.it,
});
beforeAll(async () => {
  database = await startPostgres();
  const known = new Map<string, Action<any>>([report, nightly].map((one) => [one.name, one]));
  machine = await createMachine({
    database: database.url,
    find: (name) => known.get(name),
    longest: 200,
  });
  await machine.apply([...known.values()]);
  machine.work();
}, 60_000);
afterAll(async () => {
  await machine.close();
  await database.stop();
});
const end = async (one: Action<any>, who: string | null) =>
  machine.settled((await machine.start(one, {}, { who })).id);

test("a question that takes too long is stopped, and the log says which one it was", async () => {
  const why =
    "took longer than 0.2 seconds and was stopped. An index in the model may help: select 'done'";
  await expect(machine.read({ who: "ana" }, sleep)).rejects.toThrow(why);
  const call = await end(report, "ana");
  expect([call.status, (call as any).trouble]).toEqual(["failed", expect.stringContaining(why)]);
});

test("a job and what the project itself reads take as long as they need", async () => {
  expect((await end(nightly, null)).output).toBe("done");
  expect(await machine.read({ who: null }, sleep)).toEqual([{ it: "done" }]);
});

const slow = (who: string) => sql("select $1::text as who from pg_sleep(0.55)", [who]);

test("a question that was slow is named once in the log, with its place in the project", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  await machine.read({ who: null }, async () => [await slow("ana"), await slow("bob")]);
  const said = warn.mock.calls.map(([words]) => String(words));
  warn.mockRestore();
  expect(said).toHaveLength(1);
  expect(said[0]).toMatch(
    /took \d{3} ms \(.*longest\.test\.ts:\d+\)\. An index .*: select \$1::text/,
  );
  expect(said[0]).not.toContain("ana");
});
