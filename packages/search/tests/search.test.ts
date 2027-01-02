import type { Model } from "@sdk-e/sawhorse-core";
import { asProject, field, model, sql, z } from "sawhorse";
import { afterAll, beforeAll, expect, test } from "vitest";
import { find, finder, type Engine } from "../src/index.ts";
import { distance } from "../src/words.ts";
import { build } from "./house.ts";

const kept = (name: string, rules: object, more = {}) =>
  model({
    name,
    fields: { title: field.text(), body: field.longText().optional(), ...more },
    search: true,
    ...rules,
  }) as Model;
const own = kept("own", {});
const article = kept(
  "article",
  { read: "everybody" },
  { text: z.string().meta({ kind: "illustrated" }).default("") },
);
const all = [
  own,
  // With fields that are called as the search calls its own columns.
  kept(
    "open",
    { read: "everybody" },
    {
      model: field.text().optional(),
      rank: field.text().optional(),
      record: field.text().optional(),
    },
  ),
  kept("members", { read: "signed-in" }),
  kept("house", { read: "organization" }),
  kept("staff-only", { read: "role:admin" }),
  kept("reply", { read: "with:about" }, { about: field.link("own").optional() }),
  article,
  kept("odd", { read: `sql:title like '%shared%'` }),
];
const quiet = model({ name: "quiet", fields: { title: field.text() }, read: "everybody" });
let house: Awaited<ReturnType<typeof build>>;
beforeAll(async () => {
  house = await build([...all, quiet], { pages: { own: "/things/:id" } });
});
afterAll(() => house.machine.close());

const PEOPLE = ["ana", "ben", "ana@acme", "cleo@acme", "dan@other", "boss", "guest:1", "guest:2"];
const ids = (rows: { id: string }[]) => rows.map(({ id }) => id).toSorted();

test("whoever searches finds exactly what their lists show, whatever rule a model has", async () => {
  for (const who of PEOPLE)
    await house.as(who, async () => {
      const { id } = await own.create({ title: `Harbour plan of ${who}`, body: "secret" });
      for (const one of all.slice(1))
        await one.create({
          title: `Harbour ${who === "ben" ? "shared" : "plan"}`,
          ...(one.name === "reply" && { about: id }),
        });
    });
  await house.as("ben", () => quiet.create({ title: "Harbour" }));
  for (const who of PEOPLE) {
    const seen = await house.as(who, async () =>
      (await Promise.all(all.map((one) => one.list()))).flat(),
    );
    const found = await house.as(who, () => find("harbour", { limit: 100 }));
    expect([who, ids(found)]).toEqual([who, ids(seen)]);
    // A mistake, one of many words, or the number of a record give no way around it.
    expect(ids(await house.as(who, () => find("habrour", { limit: 100 })))).toEqual(ids(seen));
    expect(
      ids(await house.as(who, () => find("zebra harbour", { any: true, limit: 100 }))),
    ).toEqual(ids(seen));
    expect(ids(await house.visit("text=harbour&limit=100", { who }))).toEqual(ids(seen));
  }
  expect(await house.as("ben", () => find("cleo"))).toEqual([]);
});

test("the limit counts what one may read, so it says nothing about the rest", async () => {
  await house.as("cleo@acme", async () => {
    for (let n = 0; n < 30; n++) await own.create({ title: "Lantern lantern lantern" });
  });
  await house.as("ben", () => own.create({ title: "One lantern among others" }));
  expect(await house.as("ben", () => find("lantern", { limit: 1 }))).toHaveLength(1);
});

test("the project's own code can't read the words of others either", async () => {
  for (const table of ["search.entry", "search.word", "search.model"])
    await expect(house.as("boss", () => sql(`select * from ${table}`))).rejects.toThrow(
      "permission denied",
    );
});

test("the key of a program finds only in the lists its person named", async () => {
  const by = { who: "ana", agent: "key:1", actions: ["list-open"] };
  expect(
    new Set((await house.visit("text=harbour", by)).map(({ model: one }: any) => one)),
  ).toEqual(new Set(["open"]));
  expect(await house.visit("text=harbour&in=own", by)).toEqual([]);
});

test("a change counts at once: other words, another owner, gone", async () => {
  const { id } = await house.as("ana", () => own.create({ title: "Bicycle", body: "It is red." }));
  expect(await house.as("ana", () => find("bicycle"))).toMatchObject([
    {
      model: "own",
      kind: "Own",
      id,
      title: "Bicycle",
      text: "It is red.",
      address: `/things/${id}`,
    },
  ]);
  await house.as("ana", () => own.change(id, { title: "Tricycle" }));
  expect(await house.as("ana", () => find("red bicycle"))).toEqual([]);
  await house.as(null, () => own.change(id, { owner: "ben" } as never));
  expect(await house.as("ana", () => find("tricycle"))).toEqual([]);
  expect(await house.as("ben", () => find("tricycle"))).toHaveLength(1);
  await house.as("ben", () => own.remove(id));
  expect(await house.as("ben", () => find("tricycle"))).toEqual([]);
});

test("accents, mistakes, beginnings and scripts without spaces", async () => {
  const titles = [
    "Crème brûlée à Łódź",
    "Straßenfest",
    "图书馆在哪里",
    "أحمد في المكتبة",
    "ห้องสมุดประชาชน",
    "도서관 안내",
    "Библиотека",
    "विद्यालय",
  ];
  await house.as("zoe", async () => {
    for (const title of titles) await own.create({ title });
  });
  const cases: [string, number][] = [
    ["creme brulee", 0],
    ["lodz", 0],
    ["bruele", 0],
    ["CRÈM", 0],
    ["strassenfest", 1],
    ["Strasen", 1],
    ["书馆", 2],
    ["احمد", 3],
    ["สมุด", 4],
    ["도서관", 5],
    ["библиотека", 6],
    ["библотека", 6],
    ["विद्यालय", 7],
  ];
  for (const [text, at] of cases)
    expect([text, (await house.as("zoe", () => find(text))).map(({ title }) => title)]).toEqual([
      text,
      [titles[at]],
    ]);
  for (const text of ["", "'", "& | ! :* <-> (", "\\", "馆图", "%"])
    expect(await house.as("zoe", () => find(text))).toEqual([]);
});

test("the best comes first, and of a long text the place that fits", async () => {
  await house.as("max", async () => {
    await own.create({
      title: "Rules",
      body: `${"Nothing here. ".repeat(100)}Return a tool within 14 days. ${"More words. ".repeat(100)}`,
    });
    await own.create({ title: "Return", body: "How it works." });
  });
  const found = await house.as("max", () => find("return"));
  expect(found.map(({ title }) => title)).toEqual(["Return", "Rules"]);
  expect(found[1]!.text).toMatch(/^…Return a tool within 14 days\./);
  const asked = await house.as("max", () =>
    find("how many days until I return a tool?", { any: true }),
  );
  expect(asked[0]!.title).toBe("Rules");
});

test("a formatted text counts, and is shown as it is read", async () => {
  const { id } = await house.as("max", () =>
    article.create({
      title: "Herons",
      text: "## By the **lake**\n\n- Three [herons](https://pelican.example/stork) at 2 * 3 metres, snake_case\n\n![A nest](https://pelican.example/0198)\n\n1\\. It isn't *over*.",
    }),
  );
  const seen = (words: string) => house.as("zoe", () => find(words));
  expect(await seen("lake nest")).toMatchObject([
    {
      id,
      text: "By the lake\n\nThree herons at 2 * 3 metres, snake_case\n\nA nest\n\n1. It isn't over.",
    },
  ]);
  for (const hidden of ["pelican", "stork", "0198"]) expect(await seen(hidden)).toEqual([]);
});

test("how far two words are apart", () => {
  expect([
    distance("tool", "tool"),
    distance("tool", "tolo"),
    distance("tool", "tools"),
    distance("", "ab"),
  ]).toEqual([0, 1, 1, 2]);
});

test("a model that is searched later has its old records too", async () => {
  Object.assign(quiet, { search: ["title"] });
  const { machine } = house;
  const { search } = await import("../src/index.ts");
  const things = [...all, quiet].map((made) => ({ kind: "model", name: made.name, made }));
  const again = async () =>
    (await search().begin({ machine, things: () => things } as never)).ready!();
  await Promise.all([again(), again()]);
  expect(await house.as("ana", () => find("harbour", { in: [quiet] }))).toHaveLength(1);
  await house.as("ana", () => asProject(() => quiet.create({ title: "Harbour two" })));
  expect(await house.as("ana", () => find("harbour", { in: ["quiet"] }))).toHaveLength(2);
});

test("an engine of its own hears every change, shows nobody more, and may fail", async () => {
  const held = new Map<string, string>();
  let broken = false;
  const engine: Engine = {
    async put(some) {
      if (broken) throw new Error("down");
      for (const { title, text, ...one } of some)
        held.set(`${one.model} ${one.id}`, `${title} ${text}`);
    },
    async drop(some) {
      for (const one of some) held.delete(`${one.model} ${one.id}`);
    },
    async find(text) {
      if (broken) throw new Error("down");
      return [...held]
        .filter(([, has]) => has.includes(text))
        .map(([key]) => ({ model: key.split(" ")[0]!, id: key.split(" ")[1]! }));
    },
  };
  const note = kept("note", {});
  const other = await build([note], { engine });
  try {
    const titles = (who: string, text: string) =>
      other.as(who, async () => (await find(text)).map(({ title }) => title));
    const { id } = await other.as("ana", () => note.create({ title: "Blue lantern" }));
    await other.as("ben", () => note.create({ title: "Red lantern" }));
    await other.run("search-send");
    expect(held.size).toBe(2);
    expect(await titles("ana", "lantern")).toEqual(["Blue lantern"]);
    expect(await titles("guest:1", "lantern")).toEqual([]);
    broken = true;
    await other.as("ana", () => note.change(id, { title: "Green lamp" }));
    await expect(other.run("search-send")).rejects.toThrow("down");
    expect(await titles("ana", "green")).toEqual(["Green lamp"]);
    broken = false;
    await other.run("search-send");
    expect(held.get(`note ${id}`)).toBe("Green lamp ");
    await other.as("ana", () => note.remove(id));
    await other.run("search-send");
    expect(held.size).toBe(1);
    await other.run("search-tidy");
    expect(await other.machine.rows("select from search.entry")).toHaveLength(1);
    expect(await other.machine.rows("select from search.word where word = 'green'")).toEqual([]);
  } finally {
    await other.machine.close();
  }
});

test("an agent is told when what it finds may be written by strangers", async () => {
  const letter = kept("letter", { read: "everybody", write: "everybody" });
  const other = await build([letter, kept("diary", {})]);
  await other.machine.close();
  expect([{}, { in: ["letter"] }, { in: ["diary"] }].map((one) => finder(one).untrusted)).toEqual([
    true,
    true,
    false,
  ]);
});
