import {
  camelCase as camel,
  kebabCase as kebab,
  pascalCase as pascal,
  snakeCase as snake,
} from "es-toolkit";
import { languageOf } from "./here.ts";
import { collapseWhitespace, removeAccents } from "./words.ts";

/**
 * As names are written in code.
 * @example camelCase("Date of birth") // "dateOfBirth"
 */
export const camelCase = (text: string): string => camel(removeAccents(text));
/**
 * As types and components are named.
 * @example pascalCase("date of birth") // "DateOfBirth"
 */
export const pascalCase = (text: string): string => pascal(removeAccents(text));
/**
 * As files and CSS are named. For an address of a page there is `slugify`.
 * @example kebabCase("dateOfBirth") // "date-of-birth"
 */
export const kebabCase = (text: string): string => kebab(removeAccents(text));
/**
 * As columns of a database are named.
 * @example snakeCase("dateOfBirth") // "date_of_birth"
 */
export const snakeCase = (text: string): string => snake(removeAccents(text));

const wordsIn = (text: string, language: string) =>
  [...new Intl.Segmenter(language, { granularity: "word" }).segment(text)].filter(
    ({ isWordLike }) => isWordLike,
  );
/**
 * How many words, also in a language that writes none apart, such as Japanese.
 * @example wordCount("It's a long walk.") // 4
 */
export const wordCount = (text: string, language: string = languageOf()): number =>
  wordsIn(text, language).length;

/**
 * How many minutes it takes to read, at 230 words each. At least one.
 * @example readingTime("A short note.") // 1
 */
export const readingTime = (text: string, language?: string): number =>
  Math.max(1, Math.round(wordCount(text, language) / 230));

const SIGNS: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  hellip: "…",
  ndash: "–",
  mdash: "—",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  laquo: "«",
  raquo: "»",
  euro: "€",
  copy: "©",
};
function signOf(whole: string, name: string): string {
  if (!name.startsWith("#")) return SIGNS[name.toLowerCase()] ?? whole;
  const at = /^#x/i.test(name) ? Number.parseInt(name.slice(2), 16) : Number(name.slice(1));
  return at > 0 && at <= 0x10ffff ? String.fromCodePoint(at) : whole;
}
/**
 * The words of a piece of HTML, for a preview or a search. What comes out is plain text, so it isn't safe as HTML again: there is `escapeHtml` for that.
 * @example stripHtml("<h1>Tea</h1><p>Hot &amp; <b>sweet</b></p>") // "Tea Hot & sweet"
 */
export function stripHtml(html: string): string {
  const words = html
    .replace(/<!--[\s\S]*?(?:-->|$)/g, "")
    .replace(/<(script|style|template|title)\b[\s\S]*?(?:<\/\1\s*>|$)/gi, " ")
    .replace(/<\/?(?:b|i|u|s|a|em|strong|span|small|mark|code|sub|sup|abbr)\b[^>]*>/gi, "")
    .replace(/<\/?[a-z!][^>]*(?:>|$)/gi, " ")
    .replace(/&(#x?[\da-f]{1,6}|[a-z]{2,8});/gi, signOf);
  return collapseWhitespace(words);
}

const plain = (text: string): string => collapseWhitespace(removeAccents(text).toLowerCase());

/**
 * How alike two texts are, from 0 to 1. Capitals and accents don't count.
 * @example similarity("Müller", "muller") // 1
 * @example similarity("kitten", "mitten") // 0.83
 */
export function similarity(one: string, other: string): number {
  const [a, b] = [[...plain(one)], [...plain(other)]];
  const longest = Math.max(a.length, b.length);
  if (longest === 0) return 1;
  // How many letters have to be changed, added or taken out.
  let row = Array.from({ length: b.length + 1 }, (_, at) => at);
  for (const [i, letter] of a.entries()) {
    const next = [i + 1];
    for (const [j, its] of b.entries())
      next.push(Math.min(next[j]! + 1, row[j + 1]! + 1, row[j]! + (letter === its ? 0 : 1)));
    row = next;
  }
  return Math.round((1 - row.at(-1)! / longest) * 100) / 100;
}

type Named<T> = (item: T) => string;
/**
 * The one of a list that somebody most likely meant, or nothing when none is near: for "did you mean".
 * @example bestMatch("Strasburg", ["Salzburg", "Strasbourg"]) // "Strasbourg"
 * @example bestMatch("Tokyo", ["Salzburg", "Strasbourg"]) // undefined
 */
export function bestMatch<T>(
  text: string,
  list: readonly T[],
  { by = String, atLeast = 0.6 }: { by?: Named<T>; atLeast?: number } = {},
): T | undefined {
  const scored = list.map((item) => ({ item, score: similarity(text, by(item)) }));
  const best = scored.reduce<(typeof scored)[number] | undefined>(
    (top, one) => (one.score > (top?.score ?? -1) ? one : top),
    undefined,
  );
  return best && best.score >= atLeast ? best.item : undefined;
}

/**
 * Those of a list on the page in which all typed words stand, in any order, without regard to capitals and accents. For thousands let the server search.
 * @example searchList(["Café René", "Tea room"], "rene caf") // ["Café René"]
 */
export function searchList<T>(
  list: readonly T[],
  text: string,
  by: Named<T> | readonly (keyof T)[] = String,
): T[] {
  const words = plain(text).split(" ").filter(Boolean);
  const textOf =
    typeof by === "function"
      ? by
      : (item: T) => by.map((name) => String(item[name] ?? "")).join("\n");
  return list.filter((item) => {
    const own = removeAccents(textOf(item)).toLowerCase();
    return words.every((word) => own.includes(word));
  });
}

/** A piece of a text, and whether it is what somebody searched for. */
export interface Piece {
  text: string;
  isMatch: boolean;
}
/**
 * A text in pieces, so that a page can mark what was searched for: `<mark>` around those that match.
 * @example highlight("Café René", "rene") // [{ text: "Café ", isMatch: false }, { text: "René", isMatch: true }]
 */
export function highlight(text: string, searched: string): Piece[] {
  const words = plain(searched).split(" ").filter(Boolean);
  // Letter by letter, because a letter and its accent may be two signs.
  const letters = [...new Intl.Segmenter().segment(text)].map(({ segment }) => segment);
  const bare = letters.map((one) => removeAccents(one).toLowerCase());
  const marked = letters.map(() => false);
  for (const word of words)
    for (let at = 0; at < bare.length; at++) {
      let [end, said] = [at, ""];
      while (said.length < word.length && end < bare.length) said += bare[end++]!;
      if (said === word) marked.fill(true, at, end);
    }
  const pieces: Piece[] = [];
  for (const [at, letter] of letters.entries()) {
    const last = pieces.at(-1);
    if (last && last.isMatch === marked[at]) last.text += letter;
    else pieces.push({ text: letter, isMatch: marked[at]! });
  }
  return pieces;
}

const LINK =
  /\bhttps?:\/\/[^\s<>"]+|\bwww\.[^\s<>"]+|(?<![\w.+-])[\w.+-]{1,64}@[\w-]+(?:\.[\w-]+)+/gi;
/** A full stop or a bracket after an address belongs to the sentence. */
function endOf(address: string): string {
  const signs = address.includes("(") ? ".,;:!?'’”»" : ".,;:!?'’”»)";
  let end = address.length;
  while (signs.includes(address[end - 1]!)) end--;
  return address.slice(0, end);
}
/** A piece of a text, with an address where it is one. */
export interface LinkPiece {
  text: string;
  href?: string;
}
/**
 * A text in pieces, so that a page can make links of the addresses somebody wrote in it. Only for the web and for mail, so nothing else can be pressed.
 * @example linkify("See example.com? No: https://example.com/a.") // [{ text: "See example.com? No: " }, { text: "https://example.com/a", href: "https://example.com/a" }, { text: "." }]
 */
export function linkify(text: string): LinkPiece[] {
  const pieces: LinkPiece[] = [];
  let done = 0;
  for (const { 0: found, index } of text.matchAll(LINK)) {
    const address = endOf(found);
    if (index > done) pieces.push({ text: text.slice(done, index) });
    const isMail = !/^(https?:|www\.)/i.test(address);
    const begins = isMail ? "mailto:" : /^www/i.test(address) ? "https://" : "";
    pieces.push({ text: address, href: begins + address });
    done = index + address.length;
  }
  if (done < text.length) pieces.push({ text: text.slice(done) });
  return pieces;
}

/**
 * Only the end of something one should recognise and not read, such as an account.
 * @example mask("FR76 3000 6000 0112 3456 7890 189") // "•••• 0189"
 */
export function mask(text: string, show = 4): string {
  const bare = text.replace(/\s/g, "");
  // Of a short one even the end would say too much.
  return bare.length >= show * 2 ? `•••• ${bare.slice(-show)}` : "••••";
}

/**
 * A name that isn't taken yet.
 * @example uniqueName("Plan", ["Plan", "Plan 2"]) // "Plan 3"
 */
export function uniqueName(name: string, taken: readonly string[]): string {
  const all = new Set(taken.map((one) => one.toLowerCase()));
  let [now, count] = [name, 1];
  while (all.has(now.toLowerCase())) now = `${name} ${++count}`;
  return now;
}
