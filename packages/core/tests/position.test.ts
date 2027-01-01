import { expect, test } from "vitest";
import { action, createMachine, field, model } from "../src/index.ts";

const shop = model({
  name: "shop",
  fields: { name: field.text(), at: field.position().optional() },
});
const kidderminster = { latitude: 52.3885, longitude: -2.249 };
const paris = { latitude: 48.8566, longitude: 2.3522 };
const open = action({
  name: "open",
  execute: async () => {
    await shop.create({ name: "Paris", at: paris });
    await shop.create({ name: "Versailles", at: { latitude: 48.8049, longitude: 2.1204 } });
    await shop.create({ name: "Lyon", at: { latitude: 45.764, longitude: 4.8357 } });
    await shop.create({ name: "Suva", at: { latitude: -18.1416, longitude: 178.4419 } });
    await shop.create({ name: "Kidderminster", at: kidderminster });
    await shop.create({ name: "Nowhere" });
  },
});

test("what lies near a place is found, also across the line where the days change", async () => {
  const machine = await createMachine({ database: "memory:", find: () => open });
  await machine.apply([shop]);
  machine.work();
  await machine.settled((await machine.start(open, null, { who: null })).id);
  const named = (at: NonNullable<Parameters<typeof shop.count>[0]>["at"]) =>
    machine.read({ who: null }, async () =>
      (await shop.list({ where: { at }, order: "name" })).map(({ name }) => name),
    );
  expect(await named({ near: paris, within: 5 })).toEqual(["Paris"]);
  expect(await named({ near: paris, within: 20 })).toEqual(["Paris", "Versailles"]);
  // 391 km, as the crow flies.
  expect(await named({ near: paris, within: 390 })).toEqual(["Paris", "Versailles"]);
  expect(await named({ near: paris, within: 393 })).toEqual(["Lyon", "Paris", "Versailles"]);
  expect(await named({ near: { latitude: -18.1416, longitude: -179.5 }, within: 250 })).toEqual([
    "Suva",
  ]);
  expect(await named(kidderminster)).toEqual(["Kidderminster"]);
  expect(await named(null)).toEqual(["Nowhere"]);
  await machine.close();
}, 60_000);

test("a position is on the earth", () => {
  expect(shop.fields[1]).toMatchObject({
    type: "position",
    fields: [{ name: "latitude" }, { name: "longitude" }],
  });
  expect(field.position().safeParse({ latitude: 91, longitude: 0 }).success).toBe(false);
});
