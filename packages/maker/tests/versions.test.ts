import { expect, test } from "vitest";
import { withImportant, withWarnings } from "../src/commands/land.ts";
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

test("the changelog warns once of a version that did harm, and only of that", () => {
  const before = "# What changed\n\n## 0.2.1\n\n- repaired\n\n## 0.2.0\n\n- more\n";
  const after = withWarnings(before, { "0.2.0": "It cost $1 & more." });
  expect(after).toContain("## 0.2.0\n\n**Don't use this version.** It cost $1 & more.\n\n- more\n");
  expect(after).toContain("## 0.2.1\n\n- repaired\n");
  expect(withWarnings(after, { "0.2.0": "It cost $1 & more." })).toBe(after);
});

test("what people have to know of a version stands first in its list, once", () => {
  const before = "# What changed\n\n## 0.2.1\n\n- repaired\n\n## 0.2.0\n\n- more\n";
  const words = { "0.2.1": "Upgrade before $1 is gone." };
  const after = withImportant(before, words);
  expect(after).toContain("## 0.2.1\n\n- **Important.** Upgrade before $1 is gone.\n- repaired\n");
  expect(after).toContain("## 0.2.0\n\n- more\n");
  expect(withImportant(after, words)).toBe(after);
});
