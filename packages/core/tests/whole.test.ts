import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";
import { upToLimit } from "../src/more.ts";
import { action, asProject, createMachine, field, model, type Machine } from "../src/index.ts";

const order = model({ name: "order", read: "everybody", fields: { name: field.text() } });
const line = model({
  name: "line",
  read: "everybody",
  fields: { order: field.link(order), n: field.number() },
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
let first = "";
beforeAll(async () => {
  machine = await createMachine({ database: "memory:", find: () => anything });
  await machine.apply([order, line]);
  machine.work();
  await as("ana", async () => {
    first = (await order.create({ name: "First" })).id;
    for (let n = 0; n < 120; n++) await line.create({ order: first, n });
  });
}, 60_000);
afterAll(() => machine.close());
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
const many = async (read: () => Promise<readonly unknown[]>) =>
  as("ana", async () => (await read()).length);
const lines = async (limit?: number) => {
  const [one] = await order.list({
    limit: 1,
    with: { lines: { of: line, ...(limit !== undefined && { limit }) } },
  });
  return one!.lines;
};

test("while one builds, a list that would leave some out without a word is refused", async () => {
  await expect(many(() => line.list())).rejects.toThrow(/line.*more than 100.*Infinity.*each/s);
  await expect(many(() => lines())).rejects.toThrow(/line.*more than 100.*Infinity/s);
  expect(await many(() => line.list({ where: { n: { below: 100 } } }))).toBe(100);
  expect(await many(() => line.list({ limit: Infinity }))).toBe(120);
  expect(await many(() => lines(Infinity))).toBe(120);
  expect(await many(() => lines(3))).toBe(3);
});

test("where people are it goes on with the first hundred, and says so once", async () => {
  vi.stubEnv("NODE_ENV", "production");
  const said = vi.spyOn(console, "warn").mockImplementation(() => {});
  expect(await many(() => line.list())).toBe(100);
  expect(await many(() => line.list())).toBe(100);
  expect(said.mock.calls).toEqual([[expect.stringMatching(/line.*more than 100/)]]);
});

test("a large limit that was not enough is said in the log: it may have been a guess", async () => {
  const said = vi.spyOn(console, "warn").mockImplementation(() => {});
  expect(await many(() => line.list({ limit: 110 }))).toBe(110);
  expect(await many(() => lines(110))).toBe(110);
  expect(said.mock.calls).toEqual([[expect.stringMatching(/line.*more than 110/)]]);
  // Who says where to begin goes through them page by page.
  expect(await many(() => line.list({ limit: 115, skip: 0 }))).toBe(115);
  expect(await many(() => line.list({ limit: 120 }))).toBe(120);
  expect(await many(() => line.list({ limit: 20 }))).toBe(20);
  expect(said).toHaveBeenCalledTimes(1);
});

test("each goes through all of them, piece by piece, also while they change", async () => {
  const seen = await as("ana", async () => {
    const all: number[] = [];
    for await (const one of line.each({
      where: { n: { from: 10 } },
      with: { order: true },
      at: 7,
    })) {
      all.push(one.n);
      expect(one.order?.name).toBe("First");
      if (one.n % 2) await line.remove(one.id);
    }
    return all;
  });
  expect(seen.toSorted((a, b) => a - b)).toEqual(Array.from({ length: 110 }, (_, n) => n + 10));
  expect(await as(null, () => asProject(() => line.count()))).toBe(65);
});

test("what comes along on a page has an end, and that is never silent", () => {
  const rows = Array.from({ length: 1001 }, (_, n) => n);
  expect(() => upToLimit("line", rows, Infinity, 1000)).toThrow(/"line" has more than 1000/);
  expect(upToLimit("line", rows.slice(1), Infinity, 1000)).toHaveLength(1000);
});
