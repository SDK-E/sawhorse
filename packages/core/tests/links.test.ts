import { afterAll, beforeAll, expect, test } from "vitest";
import { z } from "zod";
import {
  action,
  asProject,
  createMachine,
  field,
  model,
  undo,
  type Machine,
} from "../src/index.ts";

const garden = model({ name: "garden", read: "everybody", fields: { name: field.text() } });
const bed = model({
  name: "bed",
  fields: { name: field.text(), sunny: field.boolean(), garden: field.link(garden).optional() },
});
const plant = model({
  name: "plant",
  read: ["own", "role:gardener"],
  fields: {
    name: field.text(),
    ripe: field.boolean(),
    bed: field.link(bed),
    beside: field.link("plant").optional(),
  },
});
const poster = model({
  name: "poster",
  read: [["organization", "when:shown"], "when:size=huge"],
  write: ["own", ["organization", "when:size=big", "when:shown"]],
  fields: { shown: field.boolean(), size: field.choice("big", "small", "huge") },
});
/** Everybody sees that there is one, and where it leads only who may see that. */
const sign = model({ name: "sign", read: "everybody", fields: { bed: field.link(bed) } });
/** As the part for files has it. */
const stored = model({ name: "stored-file", fields: { name: field.text() } });
const album = model({
  name: "album",
  read: "everybody",
  write: "everybody",
  fields: {
    pictures: field.list(field.image()),
    pages: field
      .list(z.object({ text: field.text(), picture: field.image().optional() }))
      .optional(),
    words: z.string().meta({ kind: "formatted" }).optional(),
    corners: z.array(z.tuple([z.number(), z.number()])).optional(),
  },
});
const change = model({
  name: "swap",
  fields: { from: field.link(plant), to: field.link(plant) },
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
const ids: Record<string, string> = {};
beforeAll(async () => {
  machine = await createMachine({ database: "memory:", find: () => anything });
  await machine.apply([stored, album, poster, change, sign, plant, bed, garden]);
  machine.work();
  await as("ana", async () => {
    const home = await garden.create({ name: "Home" });
    const north = await bed.create({ name: "North", garden: home.id });
    const south = await bed.create({ name: "South", sunny: true });
    for (const [name, ripe, where] of [
      ["Basil", true, south],
      ["Mint", false, north],
      ["Rose", true, north],
      ["Thyme", false, north],
    ] as const)
      ids[name] = (await plant.create({ name, ripe, bed: where.id })).id;
    await sign.create({ bed: north.id });
    ids["North"] = north.id;
  });
}, 60_000);
afterAll(() => machine.close());

test("what a link leads to comes along, as deep as one asks", async () => {
  const plants = await as("ana", () =>
    plant.list({ with: { bed: { with: { garden: true } } }, order: "name" }),
  );
  const names: (string | undefined)[] = plants.map((one) => one.bed?.garden?.name);
  expect(names).toEqual([undefined, "Home", "Home", "Home"]);
  expect(plants[0]?.bed).toMatchObject({ name: "South", sunny: true, owner: "ana" });
  const one = await as("ana", () => plant.get(ids["Mint"]!, { with: { bed: true } }));
  expect(one.bed?.name).toBe("North");
});

test("what leads here comes along: all, some, the first, or how many", async () => {
  const beds = await as("ana", () =>
    bed.list({
      order: "name",
      with: {
        plants: plant,
        ripe: { of: plant, where: { ripe: true }, count: true },
        first: { of: plant, order: "-name", limit: 1, with: { bed: true } },
      },
    }),
  );
  const [north] = beds;
  const count: number | undefined = north?.ripe;
  expect(count).toBe(1);
  expect(north?.plants.map(({ name }) => name).toSorted()).toEqual(["Mint", "Rose", "Thyme"]);
  expect(north?.plants[0]).not.toHaveProperty("beside");
  expect(north?.first.map((one) => [one.name, one.bed?.name])).toEqual([["Thyme", "North"]]);
  const sunnyOnly = await as("ana", () =>
    garden.list({ with: { beds: { of: bed, where: { sunny: true }, some: true } } }),
  );
  expect(sunnyOnly).toEqual([]);
});

const names = (options: Parameters<typeof plant.list>[0]) =>
  as("ana", async () => (await plant.list(options)).map(({ name }) => name));
test("a list is narrowed and ordered by what a link leads to", async () => {
  expect(await names({ where: { bed: { sunny: true } } })).toEqual(["Basil"]);
  expect(await names({ where: { bed: { garden: { name: "Home" } }, ripe: true } })).toEqual([
    "Rose",
  ]);
  expect(await names({ order: "-bed.name", limit: 1 })).toEqual(["Basil"]);
  expect(await names({ where: { beside: null, bed: ids["North"] }, order: "name" })).toHaveLength(
    3,
  );
  await expect(names({ where: { bed: { colour: "red" } } as never })).rejects.toThrow(
    '"bed" knows no "colour"',
  );
  await expect(names({ order: 'bed.name"; --' as never })).rejects.toThrow("knows no");
});

test("rights hold on both sides, also for who only guesses", async () => {
  const [seen] = await as("bo", () => sign.list({ with: { bed: true } }));
  expect(seen).not.toHaveProperty("bed");
  expect(await as("bo", () => sign.list({ where: { bed: { name: "North" } } }))).toEqual([]);
  expect(
    await as("bo", () => garden.list({ with: { beds: { of: bed, count: true } } })),
  ).toMatchObject([{ beds: 0 }]);
  const [mint] = await as("ana", () => plant.list({ where: { name: "Mint" }, names: true }));
  expect(mint).toMatchObject({ bed: ids["North"], names: { id: "Mint", bed: "North" } });
  expect(await as("bo", () => sign.list({ names: true }))).toMatchObject([
    { names: { bed: null } },
  ]);
  const all = await as("bo", () => asProject(() => sign.list({ with: { bed: true } })));
  expect(all[0]?.bed?.name).toBe("North");
});

test("what is unclear is said", async () => {
  const bad = (all: object) => as("ana", () => plant.list({ with: all as never }));
  await expect(bad({ swaps: change })).rejects.toThrow("Say by: from or to");
  await expect(bad({ name: true })).rejects.toThrow('no link "name"');
  await expect(bad({ beds: bed })).rejects.toThrow("bed has no link to plant");
  expect(
    await as("ana", () => plant.list({ with: { swaps: { of: change, by: "to" } } })),
  ).toHaveLength(4);
});

test("what went with a removed record comes back with it", async () => {
  const [bedId, , twig] = await as("ana", async () => {
    const west = await bed.create({ name: "West" });
    const sage = await plant.create({ name: "Sage", bed: west.id });
    const by = await plant.create({ name: "Dill", bed: ids["North"]!, beside: sage.id });
    await sign.create({ bed: west.id });
    return [west.id, sage.id, by.id];
  });
  work = () => bed.remove(bedId!);
  const gone = await machine.start(anything, null, { who: "ana" });
  await machine.settled(gone.id);
  expect((await as("ana", () => plant.get(twig!))).beside).toBeUndefined();
  expect(await as("ana", () => undo(gone.id))).toBe(4);
  expect(await as("ana", () => plant.list({ where: { bed: bedId! } }))).toMatchObject([
    { name: "Sage" },
  ]);
  expect((await as("ana", () => plant.get(twig!))).beside).toBeTruthy();
});

test("rules in a list of their own only count together", async () => {
  const made = await as("ana@club", async () => {
    const all = [];
    for (const [shown, size] of [
      [true, "big"],
      [true, "small"],
      [false, "big"],
      [false, "huge"],
    ] as const)
      all.push((await poster.create({ shown, size })).id);
    return all;
  });
  const seen = async (who: string) => {
    const all = await as(who, () => poster.list());
    return made.map((id) => all.some((one) => one.id === id));
  };
  expect(await seen("ana@club")).toEqual([true, true, true, true]);
  expect(await seen("bo@club")).toEqual([true, true, false, true]);
  expect(await seen("cy@other")).toEqual([false, false, false, true]);
  await as("bo@club", () => poster.change(made[0]!, { size: "big" }));
  await expect(as("bo@club", () => poster.change(made[1]!, { size: "big" }))).rejects.toThrow();
  const wrong = model({ name: "wrong", read: "when:size", fields: { size: field.text() } });
  await expect(machine.apply([poster, change, sign, plant, bed, garden, wrong])).rejects.toThrow(
    '"when:size" is no rule',
  );
});

test("nobody puts a file they can't see into a list, however deep, or into a formatted text, and what was there may stay", async () => {
  const hers = await as("ana", () => stored.create({ name: "hers" }));
  const his = await as("bo", () => stored.create({ name: "his" }));
  const made = await as("ana", () =>
    album.create({ pictures: [hers.id, hers.id], corners: [[0, 1]] }),
  );
  expect(made.corners).toEqual([[0, 1]]);
  await expect(as("bo", () => album.create({ pictures: [his.id, hers.id] }))).rejects.toThrow(
    "There is no such stored-file.",
  );
  await expect(
    as("bo", () => album.create({ pictures: [], pages: [{ text: "", picture: hers.id }] })),
  ).rejects.toThrow("There is no such stored-file.");
  const words = `Look: ![A rose](/api/files/${hers.id}?width=640)`;
  await expect(as("bo", () => album.create({ pictures: [], words }))).rejects.toThrow(
    "There is no such stored-file.",
  );
  expect((await as("ana", () => album.create({ pictures: [], words }))).words).toBe(words);
  // Bo may change the album and can't see her file here. He keeps it, and adds his.
  const both = await as("bo", () =>
    album.change(made.id, { pictures: [hers.id, his.id], pages: [{ text: "One" }] }),
  );
  expect(both.pictures).toEqual([hers.id, his.id]);
});
