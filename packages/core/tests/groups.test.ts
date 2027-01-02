import { afterAll, beforeAll, expect, expectTypeOf, test } from "vitest";
import { action, asProject, createMachine, field, model, type Machine } from "../src/index.ts";

const room = model({ name: "room", read: "everybody", fields: { name: field.text() } });
const sale = model({
  name: "sale",
  read: ["own", "role:teller"],
  fields: {
    on: field.date(),
    at: field.time().optional(),
    kind: field.choice("ticket", "book"),
    price: field.money("EUR"),
    hours: field.number().optional(),
    room: field.link(room).optional(),
    note: field.longText().optional(),
  },
});
const gift = model({
  name: "gift",
  read: "everybody",
  fields: { amount: field.money("currency"), currency: field.choice("EUR", "CHF") },
});

let work: () => Promise<unknown> = async () => undefined;
const anything = action({ name: "anything", execute: () => work() });
let machine: Machine;
async function as<T>(who: string | null, does: () => Promise<T>): Promise<T> {
  work = does;
  const { id } = await machine.start(anything, null, { who });
  const { output, trouble, status } = await machine.settled(id);
  if (status === "failed") throw new Error(trouble ?? "");
  return output as T;
}
let hall = "";
beforeAll(async () => {
  machine = await createMachine({ database: "memory:", find: () => anything });
  await machine.apply([sale, room, gift]);
  machine.work();
  await as("ana", async () => {
    hall = (await room.create({ name: "Hall" })).id;
    // 23:30 in London is the next day, and the next month, in Paris.
    await sale.create({ on: "2026-01-31", at: "2026-01-31T23:30:00Z", kind: "ticket", price: 0.1 });
    await sale.create({ on: "2026-01-02", kind: "book", price: 0.2, hours: 1.5, room: hall });
    await sale.create({ on: "2026-02-01", kind: "ticket", price: 10, hours: 2 });
    await gift.create({ amount: 5, currency: "EUR" });
    await gift.create({ amount: 7, currency: "CHF" });
  });
  await as("bob", () => sale.create({ on: "2026-02-03", kind: "book", price: 100 }));
}, 60_000);
afterAll(() => machine.close());

const months = () => sale.groups({ by: ["on:month", "kind"], sum: ["price", "hours"] });
const all = () => sale.groups({ by: "on:month", sum: "price" });
const whole = (kind: "ticket" | "book") => () => sale.groups({ sum: "price", where: { kind } });
const at = (step: "day" | "week" | "month" | "quarter" | "year", zone?: string) =>
  as("ana", () =>
    sale.groups({ by: `at:${step}`, where: { at: { above: "2026-01-01T00:00:00Z" } }, zone }),
  ).then(([one]) => one!.at);
const asks = (options: object) => as("ana", () => sale.groups(options as never));
const gifts = (by?: "currency") =>
  as("ana", () => gift.groups({ sum: "amount", ...(by && { by }) }));
const ask = (input: object) =>
  as("ana", async () => sale.tools.groups.execute(input as never, undefined as never));

test("sums up by month and by kind, only what this person may see", async () => {
  expect(await as("ana", months)).toEqual([
    { on: "2026-01", kind: "book", count: 1, price: 0.2, hours: 1.5 },
    { on: "2026-01", kind: "ticket", count: 1, price: 0.1, hours: 0 },
    { on: "2026-02", kind: "ticket", count: 1, price: 10, hours: 2 },
  ]);
  expect(await as(null, () => asProject(all))).toEqual([
    { on: "2026-01", count: 2, price: 0.3 },
    { on: "2026-02", count: 2, price: 110 },
  ]);
  expect(await as("eve", all)).toEqual([]);
});

test("without by it is one sum, also of nothing", async () => {
  expect(await as("ana", whole("ticket"))).toEqual([{ count: 2, price: 10.1 }]);
  expect(await as("eve", whole("book"))).toEqual([{ count: 0, price: 0 }]);
});

test("a day begins where one says, and each step has its own words", async () => {
  expect(await at("month")).toBe("2026-01");
  expect(await at("month", "Europe/Paris")).toBe("2026-02");
  expect(await at("day", "Europe/Paris")).toBe("2026-02-01");
  expect(await at("week", "Europe/Paris")).toBe("2026-W05");
  expect(await at("quarter")).toBe("2026-Q1");
  expect(await at("year")).toBe("2026");
});

test("what has no value stands by itself, and a link has the name of what it leads to", async () => {
  const rooms = await as("ana", () => sale.groups({ by: "room", names: true }));
  expect(rooms).toEqual([
    { room: hall, count: 1, names: { room: "Hall" } },
    { count: 2, names: {} },
  ]);
});

test("says what can't be added up", async () => {
  await expect(asks({ sum: "kind" })).rejects.toThrow(/"kind".*number/);
  await expect(asks({ sum: "nothing" })).rejects.toThrow(/no field "nothing"/);
  await expect(asks({ by: "note" })).rejects.toThrow(/by "note"/);
  await expect(asks({ by: "at" })).rejects.toThrow(/at:day/);
  await expect(asks({ by: "kind:month" })).rejects.toThrow(/"kind" is no time/);
  await expect(asks({ by: "on:century" })).rejects.toThrow(/day, week, month, quarter, year/);
  await expect(asks({ by: "at:day", zone: "Mars/Base" })).rejects.toThrow(/Mars\/Base/);
  await expect(gifts()).rejects.toThrow(/by: "currency"/);
  expect(await gifts("currency")).toEqual([
    { currency: "CHF", count: 1, amount: 7 },
    { currency: "EUR", count: 1, amount: 5 },
  ]);
});

test("an agent asks the same with its tool, in words it can get wrong", async () => {
  const where = { kind: "ticket" };
  expect(await ask({ by: ["on:year"], sum: ["price"], where })).toEqual([
    { on: "2026", count: 2, price: 10.1 },
  ]);
  await expect(ask({ by: ["when"] })).rejects.toThrow('no field "when"');
});

test("a group tells the lowest, the average and the highest, by the hour too", async () => {
  expect(await asks({ by: "kind", spread: ["price", "hours"] })).toEqual([
    {
      kind: "book",
      count: 1,
      price: { lowest: 0.2, average: 0.2, highest: 0.2 },
      hours: { lowest: 1.5, average: 1.5, highest: 1.5 },
    },
    {
      kind: "ticket",
      count: 2,
      price: { lowest: 0.1, average: 5.05, highest: 10 },
      hours: { lowest: 2, average: 2, highest: 2 },
    },
  ]);
  const set = { at: { above: "2026-01-01T00:00:00Z" } };
  // The ticket says no hours, so there is nothing to tell of them.
  expect(await asks({ by: "at:hour", spread: "hours", where: set, zone: "Europe/Paris" })).toEqual([
    { at: "2026-02-01T00", count: 1 },
  ]);
  expect(await asks({ by: "at:minute", where: set, zone: "UTC" })).toEqual([
    { at: "2026-01-31T23:30", count: 1 },
  ]);
  await expect(asks({ by: "on:hour" })).rejects.toThrow(`"on" is a day, so it has no hour.`);
  await expect(asks({ sum: "price", spread: "price" })).rejects.toThrow("asked for in two ways");
  await expect(asks({ spread: "kind" })).rejects.toThrow(`"kind" is not a number.`);
});

const prices = () => sale.groups({ by: "at:hour", spread: "price" });

test("lowest and highest are typed, and may be left out", () => {
  type One = Awaited<ReturnType<typeof prices>>[number];
  expectTypeOf<One["price"]>().toEqualTypeOf<
    { lowest: number; average: number; highest: number } | undefined
  >();
});
