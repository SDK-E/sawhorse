/** A line such as `From: Ana <ana@example.com>`, in any language. */
const LABEL = /^\s*[*_]?[\p{L}][\p{L}\p{M} .'’-]{0,28}[*_]?\s?[::][*_]?\s*\S/u;
/** `-----Original Message-----`, or a line all across. */
const ACROSS = /^\s*(-{2,}[^-].{2,60}-{2,}|[_-]{8,})\s*$/;
/** `Re: `, `AW: `, `TR: `, `RE[2]: `, once or many times. */
const PREFIX = /^(\s*[^\s:]{1,8}(\[\d+\])?\s?[::]\s*)+/;

const isQuote = (line: string) => /^\s*>/.test(line);
const isEmpty = (line: string) => line.trim() === "";
export const coreOf = (subject: string): string => subject.replace(PREFIX, "").trim();

/** The last line with something in it above this one. */
const lastWord = (lines: string[], before: number): number => {
  let at = before - 1;
  while (at >= 0 && isEmpty(lines[at]!)) at--;
  return at;
};

/** The line above a quote: `On Thursday Ana <ana@example.com> wrote:`. Mail programs break it over two or three. */
function aboveQuote(lines: string[], quote: number): number {
  const end = lastWord(lines, quote) + 1;
  if (!/[::]\p{Cf}*\s*$/u.test(lines[end - 1] ?? "")) return quote;
  for (let first = end - 1; first >= Math.max(0, end - 3) && !isEmpty(lines[first]!); first--)
    if (/\p{N}/u.test(lines[first]!) && /[@<\p{N}]/u.test(lines.slice(first, end).join(" ")))
      if (first === 0 || isEmpty(lines[first - 1]!) || first === end - 3) return first;
  return end - 1;
}

/** Where the answered mail begins when each of its lines begins with `>`, and nothing was written below or between. */
function byMarks(lines: string[]): number {
  const quote = lines.findIndex(isQuote);
  if (quote < 0 || !lines.slice(quote).every((line) => isQuote(line) || isEmpty(line))) return -1;
  return aboveQuote(lines, quote);
}

/** Where it begins with a head: who, when, to whom, and the same subject. A form that somebody filled in has no such line. */
function byHead(lines: string[], subject: string): number {
  const core = coreOf(subject);
  for (let at = 0; at < lines.length; at++) {
    const rest = lines.slice(at, at + 8);
    const other = rest.findIndex((line) => !LABEL.test(line));
    const head = other < 0 ? rest : rest.slice(0, other);
    if (head.length >= 3) {
      const above = lastWord(lines, at);
      if (ACROSS.test(lines[above] ?? "")) return above;
      if (core && head.some((line) => line.trim().endsWith(core))) return at;
    }
    at += head.length;
  }
  return -1;
}

/** What somebody wrote now, without the mail they answer and without their signature. When nothing would be left: all of it. */
export function newWords(whole: string, subject = ""): string {
  const lines = whole.split("\n");
  const ends = [byMarks(lines), byHead(lines, subject)].filter((at) => at >= 0);
  const mine = lines.slice(0, Math.min(lines.length, ...ends));
  const signature = mine.findIndex((line) => /^-- ?$/.test(line));
  const text = (signature > 0 ? mine.slice(0, signature) : mine).join("\n").trim();
  return text || whole.trim();
}
