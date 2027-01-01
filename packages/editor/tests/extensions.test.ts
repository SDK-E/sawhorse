import { MarkdownManager } from "@tiptap/markdown";
import { expect, test } from "vitest";
import { extensions, guarded, tidied } from "../src/extensions.ts";

const manager = new MarkdownManager({ extensions });
/** Opened and saved. */
const again = (text: string): string => manager.serialize(manager.parse(text));

test.each([
  "# One\n\nSome **bold**, *slanted*, ~~gone~~ and `code`.",
  "- a\n- b\n  - c\n\n1. x\n2. y",
  "3. three\n4. four",
  "- [ ] do\n- [x] done",
  "> said\n\n```ts\nconst a = 1;\n```\n\n---\n\n[site](https://x.example)",
  "before ![a cat](/api/files/1) after",
  "one  \ntwo",
])("nothing is lost when a text is opened and saved: %s", (text) => {
  expect(again(text)).toBe(text);
});

test("a table keeps its cells and sides", () => {
  const table = again("| a | b |\n|---|--:|\n| 1 | **2** |");
  expect(table.replaceAll(/ +|(?<=-)-+/g, "")).toBe(
    "\n|a|b|\n|-|-:|\n|1|**2**|\n".replaceAll("-", "-"),
  );
  expect(again(table)).toBe(table);
});

test("words that look like signs stay words", () => {
  for (const words of [
    "# 1 in town",
    "1. May",
    "12) a",
    "- minus",
    "+ plus",
    "---",
    "===",
    "-",
    "~~~",
    "a * b",
    "a_b_c",
    "<b>",
    "&lt;",
    "[x](y)",
    "![x](y)",
    "`a`",
    "> more",
    "| a |",
  ]) {
    const doc = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: words }] }],
    };
    const back = manager.parse(manager.serialize(doc));
    expect(back.content, words).toEqual(doc.content);
  }
});

test("only the beginning of a line is guarded", () => {
  expect(guarded("No. 1. is #1 - really")).toBe("No. 1. is #1 - really");
  expect(guarded("a  \n2. b")).toBe("a  \n2\\. b");
});

test("the empty line an editor keeps at the end is no part of the text", () => {
  const empty = { type: "paragraph" };
  const said = { type: "paragraph", content: [{ type: "text", text: "One" }] };
  const text = manager.serialize({ type: "doc", content: [said, empty, said, empty, empty] });
  expect(text).toContain("&nbsp;");
  expect(tidied(text)).toMatch(/^One\n[^]*One$/);
  expect(tidied("&nbsp;")).toBe("");
});
