import { estimateTokenCount, sliceByTokens } from "tokenx";
import { findPhoneNumbersInText } from "libphonenumber-js";
import { isIban } from "./contact.ts";

/**
 * About how many tokens a text is for a model. A guess without its maker's own list, near enough to choose what fits:
 * a few in a hundred off for English, French or code, more for a short text or another script.
 * @example estimateTokens("How many seats are left?") // 6
 */
export const estimateTokens = (text: string): number => estimateTokenCount(text);

/**
 * The beginning of a text, so that it has about this many tokens at most.
 * @example truncateTokens("one two three four five", 2) // "one two"
 */
export const truncateTokens = (text: string, most: number): string =>
  estimateTokens(text) <= most ? text : sliceByTokens(text, 0, most).trimEnd();

/** How large the pieces of a text are. */
export interface ChunkOptions {
  /** So many tokens at most. Left out: 400. */
  tokens?: number | undefined;
  /** So many of the one before stand at the beginning of the next. Left out: none. */
  overlap?: number | undefined;
}

const sentencesOf = (text: string): string[] =>
  [...new Intl.Segmenter(undefined, { granularity: "sentence" }).segment(text)].map(
    ({ segment }) => segment,
  );
const wordsOf = (text: string): string[] => text.match(/\s*\S{1,60}/gu) ?? [];
const sizeOf = (parts: readonly string[]): number => estimateTokens(parts.join(""));

/** A text in paragraphs, and those that are too long in sentences, and those in words. */
function partsOf(text: string, most: number): string[] {
  const fits = (part: string) => estimateTokens(part) <= most;
  return text
    .split(/(?<=\n\s*\n)/)
    .flatMap((part) => (fits(part) ? [part] : sentencesOf(part)))
    .flatMap((part) => (fits(part) ? [part] : wordsOf(part)));
}

/**
 * A long text in pieces for a model or a search by meaning. It is cut between paragraphs, else between sentences.
 * @example chunkText("One is here. Two is there.", { tokens: 5 }) // ["One is here.", "Two is there."]
 */
export function chunkText(
  text: string,
  { tokens = 400, overlap = 0 }: ChunkOptions = {},
): string[] {
  if (!(tokens > 0 && overlap >= 0 && overlap < tokens))
    throw new RangeError("chunkText needs more than 0 tokens, and an overlap that is smaller.");
  const chunks: string[] = [];
  let now: string[] = [];
  for (const part of partsOf(text, tokens)) {
    if (now.length > 0 && sizeOf([...now, part]) > tokens) {
      chunks.push(now.join("").trim());
      now = endOf(now, Math.min(overlap, tokens - sizeOf([part])));
    }
    now.push(part);
  }
  return [...chunks, now.join("").trim()].filter(Boolean);
}
/** The last parts, as many as fit. */
function endOf(parts: readonly string[], most: number): string[] {
  const from = parts.findIndex((_, at) => sizeOf(parts.slice(at)) <= most);
  return from < 0 ? [] : parts.slice(from);
}

const line = (cells: readonly string[]): string => `| ${cells.join(" | ")} |`;
const cell = (value: unknown): string =>
  (typeof value === "object" && value !== null ? JSON.stringify(value) : String(value ?? ""))
    .replaceAll("|", "\\|")
    .replace(/\s*\n\s*/g, " ");

/**
 * Records as a table in Markdown. For a model it is shorter than JSON, because the fields stand there once.
 * @example toMarkdownTable([{ name: "Ada", born: 1815 }]) // "| name | born |\n| --- | --- |\n| Ada | 1815 |"
 * @example toMarkdownTable([{ id: "x", name: "Ada" }], ["name"]) // "| name |\n| --- |\n| Ada |"
 */
export function toMarkdownTable<T extends object>(
  rows: readonly T[],
  fields: readonly (keyof T & string)[] = [
    ...new Set(rows.flatMap((row) => Object.keys(row) as (keyof T & string)[])),
  ],
): string {
  if (fields.length === 0) return "";
  return [
    line(fields.map(cell)),
    line(fields.map(() => "---")),
    ...rows.map((row) => line(fields.map((field) => cell(row[field])))),
  ].join("\n");
}

/** What `redact` knows to hide. */
export type Secret = "key" | "card" | "iban" | "email" | "phone";
type Spans = (text: string) => { start: number; end: number }[];

const matching =
  (pattern: RegExp, fits: (found: string) => boolean = () => true): Spans =>
  (text) =>
    [...text.matchAll(pattern)]
      .filter(([found]) => fits(found))
      .map(({ index, 0: found }) => ({ start: index, end: index + found.length }));

/** The check digit of a card, as Luhn counted it. */
function isCard(text: string): boolean {
  const digits = [...text.replace(/\D/g, "")].toReversed().map(Number);
  const sum = digits.reduce(
    (all, one, at) => all + (at % 2 ? (one * 2 > 9 ? one * 2 - 9 : one * 2) : one),
    0,
  );
  return digits.length >= 13 && digits.length <= 19 && sum % 10 === 0;
}
const KEYS = [
  String.raw`-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----`,
  String.raw`\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]*`,
  String.raw`\b(?:sk|pk|rk|whsec|gh[pousr]|github_pat|glpat|xox[abprs]|npm|hf|re)[-_][\w-]{16,}`,
  String.raw`\b(?:AKIA|ASIA)[A-Z0-9]{16}\b`,
  String.raw`\bAIza[\w-]{30,}`,
  String.raw`(?<=\bBearer\s+)[\w.~+/=-]{12,}`,
  String.raw`(?<=\b(?:password|passwd|secret|token|api[_-]?key)["']?\s*[:=]\s*["']?)[^\s"',;]{6,}`,
  String.raw`(?<=:\/\/[^\s:/@]+:)[^\s@/]+(?=@)`,
];
/** In this order: what one has found, the next ones don't look at. */
const FINDERS: Readonly<Record<Secret, Spans>> = {
  key: matching(new RegExp(KEYS.join("|"), "gi")),
  card: matching(/(?<![\d.])\d(?:[ -]?\d){12,18}(?![\d.])/g, isCard),
  iban: matching(/\b[A-Z]{2}\d{2}(?: ?[A-Z\d]{4}){2,7}(?: ?[A-Z\d]{1,3})?\b/g, isIban),
  email: matching(/[\w.+'-]+@(?:[a-z\d-]+\.)+[a-z]{2,}/gi),
  phone: (text) =>
    findPhoneNumbersInText(text).map(({ startsAt, endsAt }) => ({ start: startsAt, end: endsAt })),
};

/**
 * A text without what a log, a model or another company shouldn't get: keys and passwords, cards, bank accounts, mail
 * addresses and phone numbers with their country. It finds what has a known form, not names or streets.
 * @example redact("Mail ana@example.com or call +33 6 12 34 56 78") // "Mail [email] or call [phone]"
 * @example redact("ana@example.com sent sk-abcdefghijklmnop1234", ["key"]) // "ana@example.com sent [key]"
 */
export function redact(
  text: string,
  what: readonly Secret[] = ["key", "card", "iban", "email", "phone"],
): string {
  let now = text;
  for (const kind of Object.keys(FINDERS) as Secret[]) {
    if (!what.includes(kind)) continue;
    for (const { start, end } of FINDERS[kind](now).toReversed())
      now = `${now.slice(0, start)}[${kind}]${now.slice(end)}`;
  }
  return now;
}
