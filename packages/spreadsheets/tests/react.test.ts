import { expect, test } from "vitest";
import { askedOf, regionOf } from "../src/react.tsx";

test("a list is downloaded as it stands on the page, and the page's own choice can't be filtered away", () => {
  const list = {
    of: { name: "member" },
    order: "-born",
    where: { kind: "full" },
    filters: { kind: "x", name: { has: "an" } },
  };
  expect(askedOf(list)).toEqual({
    name: "member",
    order: "-born",
    where: { kind: "full", name: { has: "an" } },
  });
  expect(askedOf({ name: "member" })).toEqual({ name: "member" });
});

test("the first of February is written otherwise in Britain and in America, so the country goes along", () => {
  expect(regionOf("en", ["en-GB", "en-US", "en"])).toBe("en-GB");
  expect(regionOf("fr", ["en-GB", "fr"])).toBe("fr");
});
