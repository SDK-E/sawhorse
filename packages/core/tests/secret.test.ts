import type { Hono } from "hono";
import { afterAll, beforeAll, expect, test } from "vitest";
import { z } from "zod";
import { createServer, type Thing } from "../src/http.ts";
import { action, createMachine, type Machine } from "../src/index.ts";

const word = "swordfish-7c41";
const makeCode = action({
  name: "make-code",
  secret: true,
  inputSchema: z.object({ pin: z.string() }),
  execute: async ({ pin }, context) => ({ code: await context.step("draw", () => word), pin }),
});
const welcome = action({
  name: "welcome",
  execute: async (_, context) => (await context.call(makeCode, { pin: "4711" })).code.length,
});
const all = [makeCode, welcome];
const things = all.map((made) => ({ kind: made.kind, name: made.name, made }) as Thing);
const find = (name: string) => things.find((one) => one.name === name)?.made as never;

let machine: Machine;
let app: Hono<any>;
beforeAll(async () => {
  machine = await createMachine({ database: "memory:", find });
  await machine.apply(all);
  machine.work();
  app = createServer({
    machine,
    dev: false,
    project: () => ({ name: "door", things, notes: [] }),
    page: () => undefined,
    whoAsks: async () => ({ who: "ana" }),
  });
}, 60_000);
afterAll(() => machine.close());

const send = async (name: string, body = {}, headers = {}): Promise<any> => {
  const answer = await app.request(`/api/actions/${name}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
  return { ...((await answer.json()) as object), status: answer.status };
};
const written = async () => JSON.stringify(await machine.rows("select * from sawhorse.every_call"));

test("whoever asked gets the answer, and then it stands nowhere", async () => {
  const headers = { "idempotency-key": "once" };
  const first = await send("make-code", { pin: "0815" }, headers);
  expect(first).toMatchObject({ status: 200, output: { code: word, pin: "0815" } });
  const now = await written();
  expect(now).toContain("make-code");
  for (const secret of [word, "0815"]) expect(now).not.toContain(secret);
  // A program that didn't hear the answer and asks again hears why there is none.
  const again = await send("make-code", { pin: "0815" }, headers);
  expect(again).toMatchObject({ status: 410, error: { code: "secret.given" } });
});

test("called by another action it is kept until that one is done, and an hour", async () => {
  expect(await send("welcome")).toMatchObject({ status: 200, output: word.length });
  await machine.rows("select sawhorse.unkeep()");
  expect(await written()).toContain(word);
  await machine.rows("update sawhorse.call set ended = ended - interval '61 minutes'");
  await machine.rows("select sawhorse.unkeep()");
  for (const secret of [word, "4711"]) expect(await written()).not.toContain(secret);
  expect(await written()).toContain("welcome");
});
