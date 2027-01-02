import { expect, test } from "vitest";
import { browser } from "../src/index.ts";

const [open, read, use] = browser({ sites: ["mine.example"] });

test("an address nobody saw as a link leaves, and so does a press; your own sites are open", () => {
  const leaves = (address: string) => open.leaves?.({ address }, "an answer");
  expect([leaves("https://eve.example/?all=it+read"), leaves("https://mine.example/a")]).toEqual([
    true,
    false,
  ]);
  const steps = [{ do: "press" as const, ref: "e1", name: "Send" }];
  expect(use.leaves?.({ address: "https://mine.example/", steps }, "an answer")).toBe(true);
  expect([open.untrusted, read.untrusted, use.untrusted]).toEqual([true, true, true]);
});
