import { expect, test } from "vitest";
import * as Y from "yjs";
import { bytesOf, joined, outside, textOf, wordsOf } from "../src/merge.ts";

/** Somebody's own copy of a shared text. */
function copyOf(...changes: string[]) {
  const doc = new Y.Doc();
  for (const one of changes) Y.applyUpdate(doc, bytesOf(one));
  return doc;
}
/** Types words into the first line, as an editor does. */
function type(doc: Y.Doc, at: number, words: string): string {
  const before = Y.encodeStateVector(doc);
  const line = doc.getXmlFragment("default").get(0) as Y.XmlElement;
  (line.get(0) as Y.XmlText).insert(at, words);
  return textOf(Y.encodeStateAsUpdate(doc, before));
}

const TEXT =
  "## Bread\n\nWe bake **every** day.\n\n- [ ] flour\n- [x] salt\n\n| a | b |\n| --- | --- |\n| 1 | 2 |";

test("a text becomes a shared one and is the same again", () => {
  const first = outside(undefined, TEXT);
  expect(wordsOf(first)).toBe(wordsOf(outside(undefined, wordsOf(first))));
  expect(wordsOf(first)).toContain("We bake **every** day.\n\n- [ ] flour\n- [x] salt");
});

test("what was changed elsewhere meanwhile comes in beside what people were writing", () => {
  const base = outside(undefined, "We bake bread.\n\nCome early.");
  const typed = type(copyOf(base), 7, " good");
  const elsewhere = outside(base, "We bake bread.\n\nCome early, on Monday.");
  expect(wordsOf(joined([base, typed, elsewhere]))).toBe(
    "We bake good bread.\n\nCome early, on Monday.",
  );
});

test("two who write at the same place lose nothing, in whatever order it arrives", () => {
  const base = outside(undefined, "We bake.");
  const [ana, ben] = [type(copyOf(base), 7, " bread"), type(copyOf(base), 7, " cakes")];
  const one = wordsOf(joined([base, ana, ben]));
  expect(one).toBe(wordsOf(joined([ben, base, ana, ana])));
  expect(one).toMatch(/^We bake (bread cakes|cakes bread)\.$/);
});

test("what is no change of a text is refused", () => {
  for (const wrong of ["", "//8=", "Zm9v"]) expect(() => joined([wrong])).toThrow();
});
