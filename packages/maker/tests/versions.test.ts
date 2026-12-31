import { expect, test } from "vitest";
import { nextVersion, readTitle } from "../src/versions.ts";

test.each([
  [undefined, "feat: first", "0.1.0"],
  ["0.1.4", "feat: more", "0.2.0"],
  ["0.1.4", "fix(door): less wrong", "0.1.5"],
  ["0.1.4", "feat!: another door", "0.2.0"],
  ["1.1.4", "feat!: another door", "2.0.0"],
  ["0.1.4", "docs: clearer", undefined],
])("after %s, %s gives %s", (current, title, next) => {
  expect(nextVersion(current, readTitle(title))).toBe(next);
});

test("a draft's mark is not part of the title", () => {
  expect(readTitle("WIP: fix: a hole").text).toBe("fix: a hole");
});

test("a title without a kind is refused, with the way to write it", () => {
  expect(() => readTitle("Repair things")).toThrow(/feat: /);
});
