import type { Hono } from "hono";
import { afterAll, beforeAll, expect, test } from "vitest";
import { z } from "zod";
import { createServer, fits, type Thing } from "../src/http.ts";
import type { Rules } from "../src/rule.ts";
import { action, createMachine, field, model, type Machine } from "../src/index.ts";

const sensor = model({ name: "heat-sensor", fields: { place: field.text() }, keys: true });
const reading = model({
  name: "reading",
  fields: { sensor: field.link(sensor), warm: field.number() },
  read: "with:sensor",
  write: "key:sensor",
});
const addReading = action({
  name: "add-reading",
  by: sensor,
  inputSchema: z.object({ sensor: z.string().optional() }),
  execute: ({ sensor: other }, { record }) =>
    reading.create({ sensor: other ?? record.id, warm: 21 }),
});
const whatItSees = action({
  name: "what-it-sees",
  by: sensor,
  limit: "2 per day",
  execute: async () => [await sensor.count(), await reading.count()],
});
const plain = action({ name: "plain", execute: (_, { record }) => record.id });
const place = action({ name: "place", execute: () => sensor.create({ place: "North" }) });
const all = [sensor, reading, addReading, whatItSees, plain, place];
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
    project: () => ({ name: "greenhouse", things, notes: [] }),
    page: () => undefined,
    whoAsks: async ({ headers }) => ({
      who: headers.get("x-who"),
      agent: headers.get("x-agent") ?? undefined,
    }),
  });
}, 60_000);
afterAll(() => machine.close());

async function call(who: string, path: string, input: object = { options: {} }): Promise<any> {
  const agent = who.startsWith("record:") ? { "x-agent": "key:good" } : {};
  const headers = { "x-who": who, ...agent, "content-type": "application/json" };
  const answer = await app.request(`/api/${path}`, {
    method: "POST",
    headers,
    body: JSON.stringify(input),
  });
  const said = (await answer.json()) as any;
  return said.error?.message ?? said.output ?? said;
}
const placed = async (who: string): Promise<string> => (await call(who, "actions/place")).id;

test("without the add-on that makes keys no record gets in", async () => {
  const who = `record:heat-sensor:${await placed("ana")}`;
  expect(await call(who, "actions/add-reading")).toMatch(/no access any more/);
});

test("with one it writes for itself only, and sees itself only", async () => {
  await machine.rows(`create or replace function sawhorse.key_roles(who text, agent text) returns text[] language sql stable as $$
    select case when agent = 'key:good' then '{record}' else '{}' end::text[] $$`);
  const [mine, other] = [await placed("ana@acme"), await placed("ana@acme")];
  const who = `record:heat-sensor:${mine}@acme`;
  const wrote = await call(who, "actions/add-reading");
  expect(wrote).toMatchObject({ sensor: mine, warm: 21, owner: who });
  expect(await call(who, "actions/add-reading", { sensor: other })).toMatch(/There is no such/);
  expect(await call(who, "actions/what-it-sees")).toEqual([1, 1]);
  // Whoever sees the sensor sees what it measured.
  expect(await call("ana@acme", "models/reading")).toHaveLength(1);
  expect(await call("ben@acme", "models/reading")).toEqual([]);
});

test("who may look after the keys is asked of a record, and of no record that one doesn't see", async () => {
  const id = await placed("eva");
  const asks = (who: string, rules: Rules) => machine.read({ who }, () => fits(sensor, id, rules));
  expect(sensor.keys).toEqual(["own"]);
  const said = [asks("eva", ["own"]), asks("eva", ["role:boss"]), asks("ben", ["signed-in"])];
  expect(await Promise.all(said)).toEqual([true, false, false]);
});

test("it may what names its model and nothing else, and nobody else may that", async () => {
  const who = `record:heat-sensor:${await placed("dora")}`;
  expect(await call(who, "actions/plain")).toBe("This key is not for plain.");
  expect(await call(who, "models/heat-sensor")).toBe("This key is not for list-heat-sensor.");
  for (const one of ["dora", "guest:x", "record:till:abc"])
    expect(await call(one, "actions/add-reading")).toMatch(/key/);
  await expect(machine.start(addReading, {}, { who: null })).rejects.toThrow("Only a key of");
  expect(await call("dora", "actions/plain")).toMatch(/went wrong|No key of a record/);
  for (const _ of [1, 2]) await call(who, "actions/what-it-sees");
  expect(await call(who, "actions/what-it-sees")).toMatch(/No more than 2 per day/);
});
