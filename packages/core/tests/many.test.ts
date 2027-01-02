import { afterAll, beforeAll, expect, test } from "vitest";
import { action, createMachine, field, model, type Machine } from "../src/index.ts";

const house = model({ name: "house", fields: { name: field.text() } });
const reading = model({
  name: "reading",
  unique: [["house", "at"]],
  fields: {
    house: field.link(house),
    at: field.time(),
    warm: field.number().max(60),
    note: field.text().optional(),
    checked: field.boolean(),
  },
});

let work: () => Promise<unknown> = async () => undefined;
const anything = action({ name: "anything", execute: () => work() });
let machine: Machine;
async function as<T>(who: string, does: () => Promise<T>): Promise<T> {
  work = does;
  const { id } = await machine.start(anything, null, { who });
  const { output, trouble, status } = await machine.settled(id);
  if (status === "failed") throw new Error(trouble ?? "");
  return output as T;
}
let north = "";
beforeAll(async () => {
  machine = await createMachine({ database: "memory:", find: () => anything });
  await machine.apply([house, reading]);
  machine.work();
  north = (await as("ana", () => house.create({ name: "North" }))).id;
}, 60_000);
afterAll(() => machine.close());

const at = (minute: number) => new Date(Date.UTC(2027, 0, 1, 0, minute)).toISOString();
const many = (length: number, warm = 20) =>
  Array.from({ length }, (_, n) => ({
    house: north,
    at: at(n),
    warm,
    ...(n % 2 && { note: "x" }),
  }));

test("many at once: all are there, each with its defaults and its history", async () => {
  expect(await as("ana", () => reading.createMany(many(1201)))).toBe(1201);
  expect(await as("ana", () => reading.count({ warm: 20, checked: false }))).toBe(1201);
  const [first] = await as("ana", () => reading.list({ where: { at: at(1) } }));
  expect(first).toMatchObject({ owner: "ana", note: "x" });
  expect(await as("ana", () => reading.history(first!.id))).toHaveLength(1);
  expect(await as("ana", () => reading.createMany([]))).toBe(0);
});

test("one that is wrong is named, and none of them is saved", async () => {
  const wrong = many(700).map((one, n) => ({ ...one, at: at(5000 + n) }));
  wrong[620]!.warm = 200;
  await expect(as("ana", () => reading.createMany(wrong))).rejects.toThrow("reading 621: warm:");
  // Those that are there already are refused too, and so is what somebody else's link leads to.
  await expect(as("ana", () => reading.createMany(many(3)))).rejects.toThrow("already");
  await expect(as("bo", () => reading.createMany(many(3)))).rejects.toThrow("no such house");
  expect(await as("ana", () => reading.count())).toBe(1201);
});

test("sent once more they are changed, and what isn't said stays", async () => {
  expect(await as("ana", () => reading.putMany(many(1300, 21)))).toBe(1300);
  expect(await as("ana", () => reading.count({ warm: 21 }))).toBe(1300);
  const [one] = many(1);
  await expect(as("ana", () => reading.putMany([one!, one!]))).rejects.toThrow("in there twice");
});
