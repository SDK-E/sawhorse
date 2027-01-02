/** One thing people want to do, by hand and with its helper. All of them stand in `docs/helpers.json`. */
export interface Helper {
  /** What one wants to do, in plain words. */
  want: string;
  /** The helper, or several that go together: `isEmail, normalizeEmail`. */
  name: string;
  before: string;
  after: string;
  /** Other words people look for. */
  also: string;
}
export interface Helpers {
  title: string;
  from: string;
  helpers: Helper[];
}

/** Words that say nothing about what somebody looks for. */
const EMPTY = new Set(
  "a an and are as at be by can do does for from get how i if in into is it its make me my need of on or so some that the their them this to use want what when with".split(
    " ",
  ),
);
/** `sorting`, `sorted` and `sorts` are `sort`. */
const stem = (word: string) =>
  word.length > 4 ? word.replace(/(?:ies|y)$/, "i").replace(/(?:ing|ed|es|s|e)$/, "") : word;
const wordsOf = (text: string) => (text.toLowerCase().match(/[\p{L}\d]+/gu) ?? []).map(stem);

const fits = (list: string[], word: string) =>
  list.includes(word) ? 1 : word.length > 2 && list.some((one) => one.startsWith(word)) ? 0.6 : 0;

/** Those that fit best first, and none that fits less than half as well as the first. Each word counts where it stands: the name most, then what one wants, then other words for it. */
export function findHelpers<T extends Helper>(all: readonly T[], asked: string): T[] {
  const looked = wordsOf(asked);
  const some = looked.filter((word) => !EMPTY.has(word));
  const words = some.length > 0 ? some : looked;
  const points = (one: T) => {
    const name = one.name.toLowerCase();
    const [want, also] = [wordsOf(one.want), wordsOf(one.also)];
    const each = words.map(
      (word) =>
        (name.split(", ").some((it) => stem(it) === word) ? 20 : 0) +
        Math.max(6 * fits(want, word), 4 * fits(also, word), name.includes(word) ? 4 : 0),
    );
    // One that has all the words goes before one that has a single word well.
    return each.reduce((sum, own) => sum + own, 0) * (each.filter(Boolean).length / each.length);
  };
  const found = all
    .map((one) => [points(one), one] as const)
    .filter(([sum]) => sum > 0)
    .toSorted(([a], [b]) => b - a);
  const best = found[0]?.[0] ?? 0;
  return found.filter(([sum]) => sum * 2 >= best).map(([, one]) => one);
}
