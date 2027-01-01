import { subscribe, tracingChannel } from "node:diagnostics_channel";
import { expect, test, vi } from "vitest";
import { withAddOns } from "../src/add-ons.ts";
import { brokeInDev } from "../src/errors.ts";

/** A project with one add-on, without a database. */
const projectWith = async (addOn: object) => {
  const config = { name: "shop", port: 3000, languages: ["en"], addOns: [addOn] };
  const whole = await withAddOns(
    { apply: async () => {} } as never,
    config as never,
    [],
    {} as never,
  );
  await whole.apply();
  return whole;
};

const gone = () => new Response("gone", { status: 410 });
const fail = () => Promise.reject(new Error("no map today"));

test("whoever measures hears of each request: its address without what was asked, and the answer", async () => {
  const told: object[] = [];
  const hear = (one: object) => void told.push({ ...one });
  tracingChannel("sawhorse:request").subscribe({ asyncEnd: hear } as never);
  const { before } = await projectWith({ name: "map", begin: () => ({ answer: gone }) });
  await before.request("/api/map/here?secret=1", { method: "PUT" });
  expect(told).toEqual([{ method: "PUT", path: "/api/map/here", status: 410 }]);
});

test("an error nobody was meant to read is told with where it happened", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const told: unknown[] = [];
  subscribe("sawhorse:error", (one) => void told.push(one));
  const { before } = await projectWith({ name: "map", begin: () => ({ answer: fail }) });
  expect((await before.request("/api/map/here")).status).toBe(500);
  expect(told).toMatchObject([{ where: "/api/map/here", error: { message: "no map today" } }]);
});

test("while one builds, a job that breaks stands in the terminal, and its call says why", () => {
  const print = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const error = new TypeError("model.list is not a function");
  expect(brokeInDev(error, { id: "7", name: "count-orders" })).toBe(error.message);
  expect(print).toHaveBeenLastCalledWith("count-orders, call 7:", error);
});

test("an add-on can finish what it does before the program stops, but nobody waits for it forever", async () => {
  const end = vi.fn(async () => {});
  const whole = await projectWith({ name: "map", begin: () => ({ end }) });
  await whole.end();
  expect(end).toHaveBeenCalledOnce();
  const stuck = await projectWith({
    name: "map",
    begin: () => ({ end: () => new Promise(() => {}) }),
  });
  vi.useFakeTimers();
  const ended = stuck.end();
  await vi.advanceTimersByTimeAsync(3000);
  await ended;
  vi.useRealTimers();
});
