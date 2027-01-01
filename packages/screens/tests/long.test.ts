import { ask } from "@sdk-e/sawhorse-screens/live";
import { afterEach, expect, test, vi } from "vitest";
import { addressOf } from "../src/live/list.ts";

const asked: [string, RequestInit][] = [];
vi.stubGlobal("document", { documentElement: { lang: "en" } });
vi.stubGlobal("fetch", async (path: string, init: RequestInit) => {
  asked.push([path, init]);
  return Response.json([]);
});
afterEach(() => void (asked.length = 0));

test("a question too long for an address is sent, and asked once by all parts of a page", async () => {
  const where = { order: Array.from({ length: 3000 }, (_, n) => `order-${n}`) };
  const long = addressOf("line", { where });
  await Promise.all([ask(long), ask(long)]);
  expect(asked).toHaveLength(1);
  const [path, { method, body }] = asked[0]!;
  expect([path, method]).toEqual(["/api/models/line", "POST"]);
  expect(JSON.parse(body as string)).toEqual({ options: { names: true, next: true, where } });
  await ask(addressOf("line", { where: { order: "one" } }));
  expect(asked[1]![1].method).toBe("GET");
  expect(asked[1]![1].body).toBeUndefined();
});

test("all of what comes along is said in a word, because JSON has none for it", () => {
  const along = { lines: { of: { kind: "model", name: "line" }, limit: Infinity } };
  expect(decodeURIComponent(addressOf("order", { with: along }))).toContain(
    '"with":{"lines":{"of":"line","limit":"all"}}',
  );
});
