import { expect, test } from "vitest";
import { silence } from "../src/listen.ts";
import { sentences } from "../src/sentences.ts";

test("a text that grows is cut into whole sentences, each once", () => {
  const cut = sentences("en");
  expect(cut("We are op", false)).toEqual([]);
  expect(cut("We are open. Come by", false)).toEqual(["We are open."]);
  expect(cut("We are open. Come by at nine! Or", false)).toEqual(["Come by at nine!"]);
  expect(cut("We are open. Come by at nine! Or ten.", true)).toEqual(["Or ten."]);
  expect(cut("We are open. Come by at nine! Or ten.", true)).toEqual([]);
});

test("another thought begins anew, and one that was heard from its middle isn't read twice", () => {
  const cut = sentences("en");
  expect(cut("I look it up. ", true)).toEqual(["I look it up."]);
  expect(cut("There are two. Take one.", true)).toEqual(["There are two.", "Take one."]);
  const late = sentences("en");
  expect(late("second. Third. ", true)).toEqual(["second.", "Third."]);
  expect(late("First. The second. Third. Fourth.", true)).toEqual(["Fourth."]);
});

test("marks, addresses and code are not read", () => {
  const text =
    "## **Two** ways\n\n- See [the guide](https://a.example/b).\n- https://www.shop.example/a/b?c=1\n\n```ts\nconst a = 1;\n```\n\n| Day | Open |\n|---|---|\n\nDone.";
  expect(sentences("en")(text, true)).toEqual([
    "Two ways",
    "See the guide.",
    "shop.example",
    "Day, Open",
    "Done.",
  ]);
});

/** How it is judged, from how loud it is in each tenth of a second. */
const judged = (loud: readonly number[]): [what: string | undefined, after: number] => {
  const judge = silence();
  for (const [i, level] of loud.entries()) {
    const what = judge(level, (i + 1) * 100);
    if (what) return [what, (i + 1) / 10];
  }
  return [undefined, loud.length / 10];
};
const long = (level: number, seconds: number) => Array<number>(seconds * 10).fill(level);

test("it knows when somebody has finished, also in a loud room, and when nobody speaks", () => {
  expect(judged([...long(0, 1), ...long(0.1, 2), ...long(0, 3)])).toEqual(["finished", 4.5]);
  expect(judged([...long(0.1, 1), ...long(0, 1), ...long(0.1, 1), ...long(0, 3)])[1]).toBe(4.5);
  expect(judged([...long(0.008, 3), ...long(0.1, 2), ...long(0.009, 3)])[1]).toBe(6.5);
  expect(judged(long(0.002, 20))[0]).toBe("nobody");
  expect(judged([0.3, ...long(0, 20)])[0]).toBe("nobody");
});
