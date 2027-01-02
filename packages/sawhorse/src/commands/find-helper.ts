import { similarity, sortBy, sum } from "@sdk-e/sawhorse-helpers";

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
  says: string;
  /** Examples, each with its result. */
  gives?: string[];
}
export interface Helpers {
  title: string;
  from: string;
  helpers: Helper[];
}

/** Words that say nothing about what somebody looks for. */
const EMPTY =
  /^(?:a|an|and|are|as|at|be|by|can|do|does|for|from|get|how|i|if|in|into|is|it|its|make|me|my|need|of|on|or|so|some|that|the|their|them|this|to|use|want|what|when|with)$/;
/** `sorting`, `sorted` and `sorts` are `sort`. */
const stem = (word: string) =>
  word.length > 4 ? word.replace(/(?:ies|y)$/, "i").replace(/(?:ing|ed|es|s|e)$/, "") : word;
const wordsOf = (text: string) => (text.toLowerCase().match(/[\p{L}\d]+/gu) ?? []).map(stem);

/** A word nobody uses here is meant as the one that looks most like it: `tomorow`. */
const meant = (word: string, known: string[]) =>
  word.length < 5 || known.some((one) => one.startsWith(word))
    ? word
    : (known.find((one) => similarity(one, word) >= 0.8) ?? word);

const fits = (list: string[], word: string) =>
  list.includes(word) ? 1 : word.length > 2 && list.some((one) => one.startsWith(word)) ? 0.6 : 0;

/** Those that fit best first, and none that fits less than half as well as the first. Each word counts where it stands: the name most, then what one wants, then other words for it. `isSure` is false when it lacks half of the words or more: a guess. */
export function findHelpers<T extends Helper>(all: readonly T[], asked: string) {
  const looked = wordsOf(asked);
  const some = looked.filter((word) => !EMPTY.test(word));
  const known = all.flatMap(({ name, want, also }) => wordsOf(`${name} ${want} ${also}`));
  const words = (some.length > 0 ? some : looked).map((word) => meant(word, known));
  const found = all.map((one) => {
    const name = one.name.toLowerCase();
    const [want, also] = [wordsOf(one.want), wordsOf(one.also)];
    const each = words.map(
      (word) =>
        (name.split(", ").some((it) => stem(it) === word) ? 20 : 0) +
        Math.max(6 * fits(want, word), 4 * fits(also, word), name.includes(word) ? 4 : 0),
    );
    const has = each.filter(Boolean).length / each.length;
    // One that has all the words goes before one that has a single word well.
    return { ...one, isSure: has > 0.5, points: sum(each) * has };
  });
  const best = Math.max(...found.map(({ points }) => points));
  const good = found.filter(({ points }) => points > 0 && points * 2 >= best);
  return sortBy(good, "-points");
}
