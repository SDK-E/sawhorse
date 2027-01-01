import { expect, test } from "vitest";
import { shapeOf, ticksOf, type Given } from "../src/shape.ts";

const of = {
  name: "sale",
  title: "Sale",
  fields: [
    { name: "on", label: "On", type: "date" },
    { name: "kind", label: "Kind", type: "choice", options: ["ticket", "book", "other"] },
    { name: "room", label: "Room", type: "link", link: "room" },
    { name: "price", label: "Price", type: "money", currency: "EUR" },
    { name: "stars", label: "Stars", type: "number" },
  ],
};
const given = (by: string[], groups: object[], sum = ["price"]) =>
  ({ of, by, sum, groups, loading: false, error: undefined }) as unknown as Given;
const words = { language: "en", other: "Other", none: "None", write: String };

test("a month without anything stands there with nothing, and each kind has its own color", () => {
  const sums = given(
    ["on:month", "kind"],
    [
      { on: "2026-11", kind: "book", count: 1, price: 5 },
      { on: "2027-01", kind: "book", count: 2, price: 7 },
      { on: "2027-01", kind: "ticket", count: 1, price: 1 },
    ],
  );
  const shape = shapeOf(sums, { words });
  expect(shape.slots.map(({ key }) => key)).toEqual(["2026-11", "2026-12", "2027-01"]);
  // In the order of the field, with the place it has there: a filter never paints them anew.
  expect(shape.series).toEqual([
    { key: "ticket", label: "ticket", color: 0, values: [0, 0, 1] },
    { key: "book", label: "book", color: 1, values: [5, 0, 7] },
  ]);
  expect(shape.isTime).toBe(true);
  expect(shapeOf(sums, { words, from: "2026-10", to: "2027-02" }).slots).toHaveLength(5);
});

test("of kinds the biggest comes first, and the many small ones are one", () => {
  const rooms = ["a", "b", "c", "d"].map((room, at) => ({
    room,
    count: 1,
    price: at,
    names: { room: room.toUpperCase() },
  }));
  const shape = shapeOf(given(["room"], [...rooms, { count: 1, price: 2.5, names: {} }]), {
    words,
    most: 3,
  });
  expect(shape.slots.map(({ label }) => label)).toEqual(["D", "None", "Other"]);
  expect(shape.series[0]!.values).toEqual([3, 2.5, 3]);
  // Numbers stay in their own order.
  const stars = [5, 1, 3].map((one, at) => ({ stars: one, count: at }));
  expect(shapeOf(given(["stars"], stars, []), { words }).slots.map(({ key }) => key)).toEqual([
    "1",
    "3",
    "5",
  ]);
});

test("more than eight kinds in one chart are seven and the others", () => {
  const many = Array.from({ length: 10 }, (_, at) => ({ on: "2026", room: `r${at}`, count: at }));
  const { series } = shapeOf(given(["on:year", "room"], many, []), { words });
  expect(series.map(({ label }) => label)).toEqual([
    "r3",
    "r4",
    "r5",
    "r6",
    "r7",
    "r8",
    "r9",
    "Other",
  ]);
  expect(series.at(-1)!.values).toEqual([3]);
});

test("the numbers at the side are round, and nothing is always among them", () => {
  expect(ticksOf([3, 17, 42])).toEqual([0, 10, 20, 30, 40, 50]);
  expect(ticksOf([0.3])).toEqual([0, 0.1, 0.2, 0.3]);
  expect(ticksOf([-40, 110])).toEqual([-50, 0, 50, 100, 150]);
  expect(ticksOf([-40, -3])).toEqual([-40, -30, -20, -10, 0]);
  expect(ticksOf([0])).toEqual([0, 1]);
  expect(ticksOf([3], true)).toEqual([0, 1, 2, 3]);
  expect(ticksOf([1], true)).toEqual([0, 1]);
});
