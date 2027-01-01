import { createHash } from "node:crypto";
import { field, model, type Model } from "sawhorse";
import { expect, test, vi } from "vitest";
import { find } from "../src/index.ts";
import { piecesOf } from "../src/meaning.ts";
import { build } from "./house.ts";

/** Stands in for a real one: each of these lists is one thing, whatever word is used for it. */
const THINGS = [
  ["car", "automobile"],
  ["money", "refund"],
  ["rain", "weather"],
];
const SIZE = 64;
const asked: string[] = [];
let broken = false;
const meaning = {
  modelId: "stand-in",
  maxEmbeddingsPerCall: 2,
  async doEmbed({ values }: { values: string[] }) {
    if (broken) throw new Error("down");
    expect(values.length).toBeLessThanOrEqual(2);
    asked.push(...values);
    return { embeddings: values.map(numbersOf) };
  },
};
const numbersOf = (text: string): number[] =>
  Array.from({ length: SIZE }, (_, n) => {
    const thing = THINGS[Math.floor(n / 16)];
    const said = thing?.some((word) => text.toLowerCase().includes(word));
    return said ? 1 : (createHash("md5").update(`${text} ${n}`).digest()[0]! - 127) / 1270;
  });

const texts = { title: field.text(), body: field.longText().default("") };
const note = model({ name: "note", fields: texts, search: true });
const page = model({ name: "page", read: "everybody", fields: texts, search: true });
const models = [note, page] as unknown as Model[];

test("what means the same is found, by whoever may read it", async () => {
  const house = await build(models, { meaning, pages: { page: "/pages/:id" } });
  try {
    const titles = (who: string, text: string) =>
      house.as(who, async () => (await find(text)).map(({ title }) => title));
    const long = `${"Nothing to see here. ".repeat(100)}\n\nAn automobile is lent for a day.`;
    const { id } = await house.as("ana", () => note.create({ title: "Blue automobile" }));
    await house.as("boss", () => page.create({ title: "Lending", body: long }));
    await house.as("ben", async () => {
      for (let n = 0; n < 3; n++) await note.create({ title: `Automobile of Ben ${n}` });
      await note.create({ title: "Car of Ben" });
    });
    expect(await titles("ana", "car")).toEqual([]);
    await house.run("search-meaning");

    expect((await titles("ana", "car")).toSorted()).toEqual(["Blue automobile", "Lending"]);
    expect((await titles("ben", "car"))[0]).toBe("Car of Ben");
    expect(await titles("guest:1", "car")).toEqual(["Lending"]);
    expect(await titles("ana", "umbrella")).toEqual([]);
    const [found] = await house.as("guest:1", () => find("car"));
    expect(found).toMatchObject({ text: "…An automobile is lent for a day.", model: "page" });

    // Only what changed is read again, and a question only once.
    asked.length = 0;
    await house.as("ana", () => note.change(id, { title: "Blue weather" }));
    await house.run("search-meaning");
    await titles("ana", "car");
    expect(asked).toEqual(["Blue weather\n"]);
    expect(await titles("ana", "car")).toEqual(["Lending"]);
    expect(await titles("ana", "rain")).toEqual(["Blue weather"]);

    await house.as("ana", () => note.remove(id));
    await house.run("search-meaning");
    await house.run("search-tidy");
    expect(
      await house.machine.rows("select from search.meaning where model = 'note'"),
    ).toHaveLength(4);
  } finally {
    await house.machine.close();
  }
});

test("among very many that others keep to themselves, one's own is found", async () => {
  const house = await build(models, { meaning });
  try {
    await house.as("ben", async () => {
      for (let n = 0; n < 500; n++) await note.create({ title: `Automobile ${n}` });
    });
    await house.as("ana", () => note.create({ title: "The automobile of Ana, and its refund" }));
    await house.run("search-meaning");
    const found = await house.as("ana", () => find("car"));
    expect(found.map(({ title }) => title)).toEqual(["The automobile of Ana, and its refund"]);
  } finally {
    await house.machine.close();
  }
});

test("while the model doesn't answer, words are found", async () => {
  const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
  const house = await build(models, { meaning });
  try {
    await house.as("ana", () => note.create({ title: "A new bicycle" }));
    broken = true;
    await expect(house.run("search-meaning")).rejects.toThrow("down");
    expect(await house.as("ana", () => find("bicycle"))).toHaveLength(1);
    expect(warned).toHaveBeenCalledOnce();
  } finally {
    broken = false;
    warned.mockRestore();
    await house.machine.close();
  }
});

test("another model reads all again", async () => {
  const data = `file:/tmp/meaning-${process.pid}`;
  for (const modelId of ["one", "one", "two"]) {
    const house = await build(models, { meaning: { ...meaning, modelId } }, data);
    try {
      if (modelId === "one") await house.as("ana", () => note.create({ title: "Automobile" }));
      asked.length = 0;
      await house.run("search-meaning");
      expect(asked).toHaveLength(modelId === "one" ? 1 : 2);
    } finally {
      await house.machine.close();
    }
  }
});

test("a long text is cut where something new begins, and nothing of it is lost", () => {
  const told = `${"One sentence. ".repeat(60)}\n\n## Then\n${"Another! ".repeat(10)}\n\n${"x".repeat(1500)}`;
  const pieces = piecesOf(told);
  expect(pieces.join("")).toBe(told);
  expect(Math.max(...pieces.map((one) => one.length))).toBeLessThanOrEqual(600);
  expect(pieces.filter((one) => one.startsWith("## Then"))).toHaveLength(1);
  expect(piecesOf("")).toEqual([""]);
});
