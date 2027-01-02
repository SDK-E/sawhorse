import type { Field } from "@sdk-e/sawhorse-core/part";
import { expect, test } from "vitest";
import { inZone, mannerOf, valueOf } from "../src/values.ts";

const field = (type: Field["type"], more: Partial<Field> = {}): Field => ({
  name: "x",
  label: "X",
  type,
  optional: false,
  ...more,
});
/** A whole column, read as one. */
const read = (type: Field["type"], texts: string[], language = "en", more: Partial<Field> = {}) =>
  texts.map((one) => valueOf(one, field(type, more), mannerOf(texts, language, "Europe/Paris")));

test("numbers are read as their column writes them, whatever the language", () => {
  expect(read("number", ["1.234,50", "1.000"])).toEqual([1234.5, 1000]);
  expect(read("number", ["1,234.50", "1,000"], "fr")).toEqual([1234.5, 1000]);
  expect(read("money", ["12,50 €", "€ 3", "-4", "(5,00)"])).toEqual([12.5, 3, -4, -5]);
  expect(read("number", ["1\u202f234,5", "1'234"], "fr")).toEqual([1234.5, 1234]);
});

test("where a column says nothing, the language of the person decides", () => {
  expect(read("number", ["1.234"], "de")).toEqual([1234]);
  expect(read("number", ["1.234"], "en")).toEqual([1.234]);
  expect(read("date", ["01/02/2026"], "fr")).toEqual(["2026-02-01"]);
  expect(read("date", ["01/02/2026"], "en-US")).toEqual(["2026-01-02"]);
  expect(read("date", ["01/02/2026"], "en-GB")).toEqual(["2026-02-01"]);
});

test("one day over the twelfth tells how the whole column is written", () => {
  expect(read("date", ["01/02/2026", "31/12/2026"], "en-US")).toEqual(["2026-02-01", "2026-12-31"]);
  expect(read("date", ["01/02/2026", "12/31/2026"], "fr")).toEqual(["2026-01-02", "2026-12-31"]);
  expect(read("date", ["2026-02-01", "1.2.26", "1.2.1968"])).toEqual([
    "2026-02-01",
    "2026-02-01",
    "1968-02-01",
  ]);
});

test("what can't be a number or a day stays as it stands, so the field can say so", () => {
  expect(read("number", ["about 5"])).toEqual(["about 5"]);
  expect(read("date", ["tomorrow"])).toEqual(["tomorrow"]);
});

test("hours are those of the person's clock, also on the day it changes", () => {
  expect(read("time", ["2026-07-01 18:30"])).toEqual(["2026-07-01T16:30:00.000Z"]);
  expect(read("time", ["2026-01-01T10:00:00+05:00"])).toEqual(["2026-01-01T10:00:00+05:00"]);
  expect(inZone("2026-03-29T04:00:00", "Europe/Paris")).toBe("2026-03-29T02:00:00.000Z");
  expect(inZone("2026-10-25T00:30:00", "Europe/Paris")).toBe("2026-10-24T22:30:00.000Z");
  expect(inZone("2026-03-08T01:30:00", "America/New_York")).toBe("2026-03-08T06:30:00.000Z");
});

test("yes, choices and lists are read as people write them", () => {
  expect(read("boolean", ["Oui", "nein", "x", "maybe"])).toEqual([true, false, true, "maybe"]);
  const options = ["full", "half-price"];
  expect(read("choice", ["Half price", "FULL", "free"], "en", { options })).toEqual([
    "half-price",
    "full",
    "free",
  ]);
  expect(read("list", ["red; green,blue"], "en", { fields: [field("text")] })).toEqual([
    ["red", "green", "blue"],
  ]);
});
