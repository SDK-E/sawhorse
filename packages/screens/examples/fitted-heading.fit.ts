import { fillJoined, lengthJoined, type JoinedLetters } from "./fitted-heading.joined.ts";

/** How wide each letter is at three widths of the typeface, in thousandths of its size. */
export interface WideLetters {
  /** A family whose width can change, such as a variable font. */
  family: string;
  /** The three widths the table was measured at. */
  at?: readonly [number, number, number];
  table: Record<string, readonly [number, number, number]>;
}

/** Between letters of the wide line, as a share of their size. */
export const TIGHT = -0.032;
const NARROWEST = 78;
const WIDEST = 130;
const LINES = 6;
const FEW = 5;
/** A last line this short is left short: stretched, it would shout. */
const SHORT = 0.74;
/** These scripts look larger at the same size, and need more height. */
const SMALLER = 0.84;

export interface WideFit {
  size: number;
  lines: { words: string; width: number }[];
}

/** How long a line is at a size of 1, at this width of the typeface. */
export function lengthOf(
  words: string,
  width: number,
  { table, at = [75, 100, 125] }: WideLetters,
): number {
  const [narrow, middle, wide] = at;
  const other = table["n"] ?? [500, 560, 640];
  let sum = 0;
  for (const letter of words) {
    const [a, b, c] = table[letter] ?? other;
    sum +=
      width <= middle
        ? a + ((b - a) * (width - narrow)) / (middle - narrow)
        : b + ((c - b) * (width - middle)) / (wide - middle);
  }
  return sum / 1000 + words.length * TIGHT;
}

/** The split into this many lines whose lengths differ least. */
function split(words: string[], lines: number, length: (words: string[]) => number): string[][] {
  if (lines === 1) return [words];
  let best: string[][] = [words];
  let least = Infinity;
  const go = (from: number, left: number, before: string[][]): void => {
    if (left === 1) {
      const all = [...before, words.slice(from)];
      const lengths = all.map(length);
      const cost = Math.max(...lengths) - Math.min(...lengths) * 0.8;
      if (cost < least) [least, best] = [cost, all];
      return;
    }
    for (let to = from + 1; to <= words.length - left + 1; to++)
      go(to, left - 1, [...before, words.slice(from, to)]);
  };
  go(0, lines, []);
  return best;
}

function widthThatFills(words: string, room: number, letters: WideLetters): number {
  let [low, high] = [NARROWEST, WIDEST];
  for (let step = 0; step < 12; step++) {
    const middle = (low + high) / 2;
    if (lengthOf(words, middle, letters) > room) high = middle;
    else low = middle;
  }
  return low;
}

/** As few lines as fit without letters under their least size. */
function linesFor(words: string[], longest: number, length: (line: string[]) => number) {
  let lines = [words];
  for (let count = 1; count <= Math.min(LINES, words.length); count++) {
    lines = split(words, count, length);
    if (Math.max(...lines.map(length)) <= longest) break;
  }
  return lines;
}

/**
 * Works out the wide line: one size for all lines, and for each line the width of letters that fills
 * the room. Only from the table, so a browser and a phone find the same, before anything is drawn.
 */
export function fitWide(
  text: string,
  room: number,
  { least, most }: { least: number; most: number },
  letters: WideLetters,
): WideFit | undefined {
  // One sign we don't know is no harm. Another script is.
  const strange = [...text].filter((letter) => /\p{L}/u.test(letter) && !(letter in letters.table));
  if (strange.length * FEW > text.length) return undefined;
  const words = text.split(/[ \n]+/).filter(Boolean);
  const middle = (line: string[]): number => lengthOf(line.join(" "), 100, letters);
  const lines = linesFor(words, room / least, middle);
  const said = lines.map((line) => line.join(" "));
  const at = (width: number): number[] => said.map((line) => lengthOf(line, width, letters));
  const mean = at(102).reduce((sum, length) => sum + length, 0) / said.length;
  const wanted = Math.max(room / mean, ...at(WIDEST).map((length) => room / length));
  const size = Math.min(wanted, most, ...at(NARROWEST).map((length) => room / length));
  return {
    size,
    lines: said.map((line) => {
      const width = widthThatFills(line, room / size, letters);
      const stays = lengthOf(line, width, letters) * size < room * SHORT;
      return { words: line, width: stays ? Math.min(width, 114) : width };
    }),
  };
}

/** The same for letters that hold hands. Their strokes grow, not the letters. */
export function fitJoined(
  text: string,
  room: number,
  { least, most }: { least: number; most: number },
  letters: JoinedLetters,
): WideFit | undefined {
  const words = text.split(/[ \n]+/).filter(Boolean);
  if (lengthJoined(words.join(" "), letters) === undefined) return undefined;
  const length = (line: string[]): number => lengthJoined(line.join(" "), letters) ?? 0;
  const lines = linesFor(words, room / (least * SMALLER), length);
  const size = Math.min(most * SMALLER, room / Math.max(...lines.map(length)));
  return {
    size,
    lines: lines.map((line) => {
      const said = line.join(" ");
      const missing = room / size - length(line);
      const stays = length(line) * size < room * SHORT;
      return { words: stays ? said : fillJoined(said, missing, letters), width: 100 };
    }),
  };
}
