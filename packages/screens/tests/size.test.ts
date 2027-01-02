import { globSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";

/** Lines with something in them, comments left out. */
const linesOf = (file: string): number =>
  readFileSync(file, "utf8")
    .replace(/\/\*.*?\*\//gs, "")
    .split("\n")
    .filter((line) => line.trim() && !line.trim().startsWith("//")).length;

// The window is only in what a developer gets, never in a live project.
const isWindow = (file: string) => /[\\/]window([\\/]|\.tsx$)/.test(file);

test("the package stays small: 3,227 lines of code and 844 of styles, one declaration a line", () => {
  const all = globSync("src/**/*.{ts,tsx}").filter((file) => !file.endsWith("styles.ts"));
  const files = all.filter((file) => !isWindow(file));
  expect(all.filter(isWindow).reduce((sum, file) => sum + linesOf(file), 0)).toBeLessThanOrEqual(
    510,
  );
  expect(files.reduce((sum, file) => sum + linesOf(file), 0)).toBeLessThanOrEqual(3227);
  expect(linesOf("src/styles.ts")).toBeLessThanOrEqual(844);
  const packed = readFileSync("src/styles.ts", "utf8")
    .split("\n")
    .filter((line) => /;\s*\S/.test(line));
  expect(packed).toEqual([]);
});
