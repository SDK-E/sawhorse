import { beforeEach, expect, test, vi } from "vitest";

// The server knows who asks by itself, as with a cookie: the address of a list is the same for everybody.
let who = "Ada of the bakery";
let asked = 0;
let hold: Promise<unknown> | undefined;
vi.stubGlobal("document", { documentElement: { lang: "en" } });
vi.stubGlobal("fetch", async (path: string) => {
  if (path !== LIST) return Response.json({});
  asked += 1;
  const answer = Response.json([{ of: who }], { headers: { "x-models": "order" } });
  await hold;
  return answer;
});

const { ask } = await import("../src/live/client.ts");
const LIST = "/api/models/order?options=%7B%7D";

beforeEach(() => {
  [who, asked, hold] = ["Ada of the bakery", 0, undefined];
});

test("parts of a page that want the same at once ask once, and each has rows of its own", async () => {
  const heard: (string | null)[] = [];
  const all = await Promise.all(
    [1, 2, 3].map(() =>
      ask<object[]>(LIST, undefined, (it) => heard.push(it.headers.get("x-models"))),
    ),
  );
  expect(asked).toBe(1);
  expect(heard).toEqual(["order", "order", "order"]);
  all[0]!.length = 0;
  expect(all.slice(1)).toEqual([[{ of: who }], [{ of: who }]]);
});

test("no answer is kept: whoever asks later gets a new one", async () => {
  await ask(LIST);
  who = "Ben of the bakery";
  expect(await ask(LIST)).toEqual([{ of: who }]);
});

test("after a change, another sign-in or another company nobody gets an answer that was on its way", async () => {
  for (const path of ["/api/actions/add-order", "/api/auth/sign-out", "/api/auth/set-active"]) {
    who = "Ada of the bakery";
    const { promise, resolve } = Promise.withResolvers<void>();
    hold = promise;
    const before = ask(LIST);
    who = "Ada of the mill";
    await ask(path, {});
    const after = ask(LIST);
    resolve();
    expect(await before).toEqual([{ of: "Ada of the bakery" }]);
    expect(await after).toEqual([{ of: "Ada of the mill" }]);
  }
});
