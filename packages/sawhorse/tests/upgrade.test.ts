import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { arrive, later, refuse } from "../src/commands/upgrade.ts";

test("what can only mean one thing is changed by itself, and only for who comes from before", () => {
  const root = mkdtempSync(join(tmpdir(), "upgrade-"));
  mkdirSync(join(root, "src/pages"), { recursive: true });
  const file = join(root, "src/pages/index.tsx");
  writeFileSync(file, "<Old />\n<Old />\n");
  const moves = [{ since: "0.10.0", find: /<Old\b/g, to: "<New", says: "Old is New." }];
  expect(arrive(root, "0.10.0", moves)).toBe(0);
  expect(readFileSync(file, "utf8")).toContain("<Old />");
  expect(arrive(root, "0.9.3", moves)).toBe(0);
  expect(readFileSync(file, "utf8")).toBe("<New />\n<New />\n");
});

test("versions are compared as numbers", () => {
  expect([later("0.10.0", "0.9.9"), later("1.0.0", "1.0.0"), later("0.9.9", "0.10.0")]).toEqual([
    true,
    false,
    false,
  ]);
});

test("a version that did harm is not taken", () => {
  expect(() => refuse("0.73.1")).toThrow("Don't use 0.73.1. Nobody can open");
  expect(() => refuse("0.73.2")).not.toThrow();
});
