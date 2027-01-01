import { expect, test } from "vitest";
import { atOnce } from "../src/commands/check.ts";

test("a big machine runs no more files of tests at once than its memory holds", () => {
  expect([1, 2, 4, 16, 64].map(atOnce)).toEqual([1, 1, 3, 5, 5]);
});
