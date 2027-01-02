import { afterAll, beforeAll, expect, test, vi } from "vitest";
import {
  action,
  createMachine,
  field,
  forget,
  listener,
  model,
  undo,
  type Machine,
} from "../src/index.ts";

const house = model({ name: "house", fields: { name: field.text() } });
const fields = { house: field.link(house), warm: field.number() };
const kept = model({ name: "old-reading", fields });
const loose = model({ name: "old-reading", fields, history: false });
const reading = model({ name: "reading", fields, history: false });

let work: () => Promise<unknown> = async () => undefined;
const anything = action({ name: "anything", execute: () => work() });
const heard: string[] = [];
const hears = [
  listener({
    name: "hears-new",
    on: reading.created(),
    execute: async ({ record }) => void heard.push(`new ${record.warm}`),
  }),
  listener({
    name: "hears-warm",
    on: reading.changed("warm"),
    execute: async ({ record, before }) => void heard.push(`${before?.warm} to ${record.warm}`),
  }),
];
let machine: Machine;
let last = "";
async function as<T>(who: string, does: () => Promise<T>): Promise<T> {
  work = does;
  const { id } = await machine.start(anything, null, { who });
  const { output, trouble, status } = await machine.settled(id);
  if (status === "failed") throw new Error(trouble ?? "");
  last = id;
  return output as T;
}
const written = async (of: string): Promise<number> => {
  const text =
    "select count(*)::int as n from sawhorse.every_change where model = $1 and record <> ''";
  return (await machine.rows<{ n: number }>(text, [of]))[0]!.n;
};
let north = "";
beforeAll(async () => {
  const find = (name: string) => hears.find((one) => one.name === name) ?? anything;
  machine = await createMachine({ database: "memory:", find });
  await machine.apply([house, kept, reading, ...hears]);
  machine.work();
  north = (await as("ana", () => house.create({ name: "North" }))).id;
}, 60_000);
afterAll(() => machine.close());

test("without a history nothing is written down, and whoever listens still hears of each", async () => {
  const news = vi.fn();
  const stop = machine.listen("model:reading", news);
  const two = [1, 2].map((warm) => ({ house: north, warm }));
  await as("ana", () => reading.createMany(two));
  const one = (await as("ana", () => reading.first({ warm: 2 })))!;
  await as("ana", () => reading.change(one.id, { warm: 3 }));
  await expect.poll(() => heard.toSorted()).toEqual(["2 to 3", "new 1", "new 2"]);
  expect(await written("reading")).toBe(0);
  expect(news).toHaveBeenCalled();
  stop();
  await expect(as("ana", () => reading.history(one.id))).rejects.toThrow("keeps no history");
});

test("what was done there can't be taken back, and nothing is by halves", async () => {
  await as("ana", async () => {
    await house.change(north, { name: "South" });
    await reading.create({ house: north, warm: 9 });
  });
  await expect(as("ana", () => undo(last))).rejects.toThrow("reading keeps no history");
  expect((await as("ana", () => house.get(north))).name).toBe("South");
  // The readings of a house that goes are gone for good.
  const east = await as("ana", () => house.create({ name: "East" }));
  await as("ana", () => reading.create({ house: east.id, warm: 1 }));
  await as("ana", () => house.remove(east.id));
  await expect(as("ana", () => undo(last))).rejects.toThrow("reading keeps no history");
});

test("somebody who is forgotten is gone there too", async () => {
  const own = await as("bo", () => house.create({ name: "West" }));
  await as("bo", () => reading.create({ house: own.id, warm: 5 }));
  await as("bo", () => forget("bo"));
  expect(await as("bo", () => reading.count())).toBe(0);
});

test("switched off later, what was written down stays, and on again it goes on", async () => {
  const one = await as("ana", () => kept.create({ house: north, warm: 1 }));
  await machine.apply([house, loose, reading, ...hears]);
  await as("ana", () => loose.change(one.id, { warm: 2 }));
  expect(await written("old_reading")).toBe(1);
  await machine.apply([house, kept, reading, ...hears]);
  await as("ana", () => kept.change(one.id, { warm: 3 }));
  const all = await as("ana", () => kept.history(one.id));
  expect(all.map(({ after }) => after!.warm)).toEqual([3, 1]);
});
