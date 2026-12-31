import { afterAll, beforeAll, expect, test } from "vitest";
import {
  action,
  createMachine,
  sql,
  tool,
  type Action,
  type Context,
  type Machine,
} from "../src/index.ts";
import { Pause } from "../src/part.ts";

const seen = { stopped: 0, sent: 0, heard: [] as unknown[][] };
const wait = (ms: number) => new Promise((go) => setTimeout(go, ms));

const long = tool({
  name: "long",
  execute: async (_: object, { signal }: Context) => {
    await new Promise((go) => signal.addEventListener("abort", go));
    seen.stopped += 1;
  },
});
const send = tool({
  name: "send",
  effect: "send",
  execute: () => {
    seen.sent += 1;
    return "sent";
  },
});
const hear = async (last: boolean) =>
  (await sql<{ heard: unknown }>("select * from sawhorse.heard($1) heard", [last])).map(
    ({ heard }) => heard,
  );
const all: Action[] = [
  long,
  send,
  action({ name: "above", execute: (_, { call }) => call(long, {}) }),
  action({
    name: "asked",
    execute: (_, { calls }) =>
      calls([{ action: send, input: { to: "x" }, key: "1", ask: "stranger" }]),
  }),
  action({
    name: "talks",
    execute: async (_, { step }) => {
      for (let n = 1; ; n += 1) {
        const known = await step(`hear ${n}`, () => hear(false));
        seen.heard.push(known);
        await step(`work ${n}`, () => wait(200));
        // Said while it worked: once more. A real one begins again, since this save is open.
        if ((await step(`more ${n}`, () => hear(false))).length > known.length) continue;
        if ((await hear(true)).length > known.length) throw new Pause(new Date());
        return known;
      }
    },
  }),
];
const by = { who: "ada" };
let machine: Machine;
beforeAll(async () => {
  machine = await createMachine({
    database: "memory:",
    find: (n) => all.find((a) => a.name === n),
  });
  machine.work();
});
afterAll(() => machine.close());
const start = (name: string) =>
  machine.start(
    all.find((a) => a.name === name)!,
    {},
    by,
  );
const until = async <T>(look: () => Promise<T | undefined>): Promise<T> => {
  for (;;) {
    const found = await look();
    if (found) return found;
    await wait(20);
  }
};

test("who began it stops it, with all below it, also what is at work at that moment", async () => {
  const { id } = await start("above");
  await until(async () =>
    (await machine.tree(id)).find((one) => one.name === "long" && one.status === "running"),
  );
  expect(await machine.stop(id, { who: "bob" })).toBe(false);
  expect(await machine.stop(id, by)).toBe(true);
  expect((await machine.tree(id)).map(({ status, trouble }) => [status, trouble])).toEqual([
    ["failed", "Stopped."],
    ["failed", "Stopped."],
  ]);
  await until(async () => seen.stopped || undefined);
  expect(await machine.stop(id, by)).toBe(false);
});

test("a call that a person is asked about first waits, whatever its action says", async () => {
  const { id } = await start("asked");
  const { status } = await machine.settled(id);
  expect([status, seen.sent]).toEqual(["waiting", 0]);
  const [question] = await machine.waiting(by);
  expect(question).toMatchObject({ name: "send:stranger", input: { to: "x" } });
  await machine.answer(question!.id, true, by);
  expect((await machine.settled(id)).output).toEqual(["sent"]);
  expect(seen.sent).toBe(1);
});

test("what is said while it works is heard, and after its end nobody pretends to", async () => {
  const { id } = await start("talks");
  await wait(100);
  expect(await machine.steer(id, "and one more", { who: "bob" })).toBe(false);
  expect(await machine.steer(id, "in blue", by)).toBe(true);
  await until(async () => seen.heard.some((one) => one.length === 1) || undefined);
  await machine.steer(id, "and red", by);
  expect((await machine.settled(id)).output).toEqual(["in blue", "and red"]);
  expect(await machine.steer(id, "too late", by)).toBe(false);
});

test("money is put aside in all places or in none, also when many ask at once", async () => {
  const aside = (amount: number) =>
    machine
      .rows<{ over: number | null }>("select sawhorse.put_aside($1, $2, $3, $4) as over", [
        ["ada/today", "all/today"],
        [1, 2.5],
        amount,
        [new Date(Date.now() + 9999), new Date(Date.now() + 9999)],
      ])
      .then(([row]) => row!.over);
  const asides = await Promise.all(Array.from({ length: 5 }, () => aside(0.4)));
  expect(asides.filter((over) => over === null)).toHaveLength(2);
  expect(asides.filter((over) => over === 1)).toHaveLength(3);
  const { id } = await start("asked");
  await machine.rows("select sawhorse.settle_up($1, $2, 0.4, 0.1)", [
    id,
    ["ada/today", "all/today"],
  ]);
  expect(await aside(0.5)).toBe(null);
  expect(await aside(0.01)).toBe(1);
  expect(await machine.rows("select cost::float from sawhorse.call where id = $1", [id])).toEqual([
    { cost: 0.1 },
  ]);
});
