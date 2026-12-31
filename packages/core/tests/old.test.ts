import { z } from "zod";
import { afterAll, expect, test } from "vitest";
import { action, createMachine, field, forget, model, undo, type Machine } from "../src/index.ts";
import { languageNow, speaking } from "../src/part.ts";

const plant = model({
  name: "plant",
  fields: { name: field.text() },
  read: "everybody",
  write: "everybody",
});
const back = action({
  name: "back",
  inputSchema: z.object({ call: z.string() }),
  execute: ({ call }) => undo(call),
});
const speak = action({
  name: "speak",
  execute: () => [languageNow(), speaking("de", () => languageNow())],
});
const leave = action({ name: "leave", execute: (_, { who }) => forget(who!) });
const find = (name: string) =>
  [...Object.values(plant.tools), back, speak, leave].find((one) => one.name === name);
let machine: Machine;
afterAll(() => machine.close());

const count = async (table: string) =>
  (await machine.rows<{ n: number }>(`select count(*)::int as n from ${table}`))[0]!.n;

test("an old call moves away by itself, and can still be seen and taken back; it goes for good only at the age one sets", async () => {
  const database = "memory:";
  machine = await createMachine({ database, find, keep: "1 year" });
  await machine.apply([plant]);
  const press = async (one: any, input: unknown) =>
    machine.settled((await machine.start(one, input, { who: "ana" })).id);
  const stop = machine.work();
  const made = await press(plant.tools.create, { name: "Mint" });
  await stop();
  const age = (days: number, table: string) =>
    machine.rows(`update sawhorse.${table} set ended = now() - interval '${days} days'`);
  await age(40, "call");
  const again = machine.work();
  await expect.poll(() => count("sawhorse.call_old")).toBe(1);
  expect((await machine.list()).map(({ id }) => id)).toEqual([made.id]);
  expect((await press(back, { call: made.id })).output).toBe(1);
  expect(await count("plant")).toBe(0);
  await again();
  await age(400, "call_old");
  machine.work();
  await expect.poll(() => count("sawhorse.call_old")).toBe(0);
  expect(await count("sawhorse.change_old")).toBe(0);
});

test("a call knows the language of its person, and forgets it with them", async () => {
  await machine.rows("insert into sawhorse.language values ('ana', 'fr')");
  const said = async (who: string) =>
    (await machine.settled((await machine.start(speak, null, { who })).id)).output;
  expect(await said("ana@club")).toEqual(["fr", "de"]);
  expect(await said("bo")).toEqual([null, "de"]);
  await machine.settled(
    (await machine.start(plant.tools.create!, { name: "Fern" }, { who: "ana" })).id,
  );
  const copy = async () =>
    (await machine.rows<any>("select sawhorse.copy_of('{ana}') as all"))[0].all;
  expect((await copy()).records.plant).toMatchObject([{ name: "Fern", owner: "ana" }]);
  expect((await copy()).calls.at(-1)).toMatchObject({
    name: "create-plant",
    input: { name: "Fern" },
  });
  await machine.settled((await machine.start(leave, null, { who: "ana" })).id);
  expect(await said("ana")).toEqual([null, "de"]);
  expect((await copy()).records.plant).toEqual([]);
});
