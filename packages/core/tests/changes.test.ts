import { afterAll, beforeAll, expect, test } from "vitest";
import { action, createMachine, field, model, type Machine } from "../src/index.ts";
import { planFor } from "../src/part.ts";
import { startPostgres } from "./postgres.ts";

const PRIVATE = { read: "own" } as const;
const guest = (fields: Record<string, any>, changes = {}, more: object = PRIVATE) =>
  model({ name: "guest", fields, changes, ...more });
const first = {
  name: field.text(),
  last: field.text(),
  price: field.text(),
  phone: field.text().optional(),
};

let work: () => Promise<unknown> = async () => undefined;
const anything = action({ name: "anything", execute: () => work() });
let url: string;
let stop: () => void | Promise<void>;

async function withMachine<T>(does: (machine: Machine) => Promise<T>): Promise<T> {
  const machine = await createMachine({ database: url, find: () => anything });
  try {
    return await does(machine);
  } finally {
    await machine.close();
  }
}
const stored = (machine: Machine) => machine.rows<any>("select * from guest order by created");

beforeAll(async () => {
  ({ url, stop } = await startPostgres());
  await withMachine(async (machine) => {
    machine.work();
    await machine.apply([guest(first)]);
    work = () =>
      guest(first).create({ name: "Ana", last: "Diaz", price: "12.50", phone: "0600" } as any);
    const { id } = await machine.start(anything, null, { who: "ana" });
    expect(await machine.settled(id)).toMatchObject({ status: "done" });
  });
}, 60_000);
afterAll(() => stop());

test("one left and one like it came: nobody guesses, and nothing changes", async () => {
  const { name: _, ...rest } = first;
  const next = guest({ ...rest, title: field.text().optional() });
  await withMachine(async (machine) => {
    await expect(machine.apply([next])).rejects.toThrow('changes: { title: "name" }');
    expect((await stored(machine))[0]).toMatchObject({ name: "Ana" });
  });
  await expect(planFor(url, [next])).rejects.toThrow("guest.name is gone and guest.title is new");
});

const next = guest(
  { first: field.text(), last: field.text(), price: field.money("EUR"), full: field.text() },
  { first: "name", price: "price::numeric", full: "name || ' ' || last", phone: null },
);
test("seen before it runs, with how many records hold something, and nothing is touched", async () => {
  const plan = await planFor(url, [next]);
  expect(plan?.[0]?.says).toEqual([
    "~ price: text becomes money, by price::numeric Records that hold something there: 1.",
    "+ full (text), filled with name || ' ' || last",
    "~ name is called first now",
    "- phone goes for good. Records that hold something there: 1.",
  ]);
  await withMachine(async (machine) => {
    await expect(machine.apply([next], true)).rejects.toThrow("sawhorse migrate --yes");
    expect((await stored(machine))[0]).toMatchObject({ name: "Ana", phone: "0600" });
  });
});

test("a new name, another kind, filled from others, and gone for good, also from the history", async () => {
  await planFor(url, [next], true);
  expect(await planFor(url, [next])).toEqual([]);
  await withMachine(async (machine) => {
    await machine.apply([next], true);
    const [one] = await stored(machine);
    expect(one).toMatchObject({ first: "Ana", price: "12.50", full: "Ana Diaz" });
    expect(one).not.toHaveProperty("phone");
    const history = await machine.rows<any>("select after from sawhorse.change");
    expect(history).toHaveLength(1);
    expect(JSON.stringify(history)).not.toContain("0600");
    // Once: what a person wrote since then stays.
    machine.work();
    work = () => next.change(one.id, { full: "Ana María" } as any);
    const { id } = await machine.start(anything, null, { who: "ana" });
    expect(await machine.settled(id)).toMatchObject({ status: "done" });
    await machine.apply([next]);
    expect((await stored(machine))[0].full).toBe("Ana María");
    // The walls stand again.
    expect(await machine.read({ who: "bo" }, () => next.list())).toEqual([]);
    expect(await machine.read({ who: "ana" }, () => next.list())).toHaveLength(1);
  });
});
