import { expect, test } from "vitest";
import { bring } from "../src/live/list.ts";

/** A server with this many records, that gives one more than was asked for, as ours does. */
const serverWith = (count: number, size: number) => {
  const asked: number[] = [];
  const rows = Array.from({ length: count }, (_, id) => id);
  const ask = async (at: number) => {
    asked.push(at);
    return rows.slice(at * size, (at + 1) * size + 1);
  };
  return { ask, asked };
};

test("everything comes in pieces, until the last one", async () => {
  const { ask, asked } = serverWith(1200, 500);
  const parts = await bring(ask, { size: 500, wanted: Infinity, before: 0 });
  expect(parts.map((part) => part.length)).toEqual([501, 501, 200]);
  expect(asked).toEqual([0, 1, 2]);
});

test("no more pieces come than were wanted", async () => {
  const { ask, asked } = serverWith(1200, 500);
  await bring(ask, { size: 500, wanted: 700, before: 0 });
  expect(asked).toEqual([0, 1]);
  const exact = serverWith(1000, 500);
  await bring(exact.ask, { size: 500, wanted: Infinity, before: 0 });
  expect(exact.asked).toEqual([0, 1]);
});

test("a page that would need too much says so, instead of showing a part", async () => {
  const { ask } = serverWith(60_000, 500);
  await expect(bring(ask, { size: 500, wanted: Infinity, before: 0 })).rejects.toThrow("50,000");
});

test("the second time the known pieces come at once, and what is gone stays out", async () => {
  const { ask } = serverWith(300, 500);
  const parts = await bring(ask, { size: 500, wanted: Infinity, before: 3 });
  expect(parts.map((part) => part.length)).toEqual([300]);
});
