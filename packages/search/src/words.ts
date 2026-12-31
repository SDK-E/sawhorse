import { sql } from "sawhorse";

/** How many letters may be wrong. A short word with a mistake is another word. */
const mistakesIn = (word: string): number => (word.length < 4 ? 0 : word.length < 8 ? 1 : 2);

/** How many letters one would have to change, add, leave out or swap. */
export function distance(one: string, two: string): number {
  const rows = [Array.from({ length: two.length + 1 }, (_, n) => n)];
  for (let i = 1; i <= one.length; i++) {
    const row = [i];
    for (let j = 1; j <= two.length; j++) {
      const same = one[i - 1] === two[j - 1] ? 0 : 1;
      let least = Math.min(rows[i - 1]![j]! + 1, row[j - 1]! + 1, rows[i - 1]![j - 1]! + same);
      if (one[i - 1] === two[j - 2] && one[i - 2] === two[j - 1])
        least = Math.min(least, (rows[i - 2]?.[j - 2] ?? Infinity) + 1);
      row[j] = least;
    }
    rows.push(row);
  }
  return rows.at(-1)!.at(-1)!;
}

/** The same for somebody who may still be typing: the other word may go on. */
const apart = (typed: string, word: string): number =>
  Math.min(...[-1, 0, 1].map((more) => distance(typed, word.slice(0, typed.length + more))));

const NO_SPACES = /^[\u0E00-\u0EFF\u1000-\u109F\u1780-\u17FF\u3040-\u30FF\u3400-\u9FFF]$/;
export interface Asked {
  words: string[];
  /** What was typed, for the database: one condition for each word. */
  exact: string[];
  /** The same, with words that look like it. */
  loose: string[];
}
/** What somebody typed, as conditions. The last word may be only its beginning. */
export async function understand(text: string): Promise<Asked> {
  const [found] = await sql<{ plain: string }>("select search.plain($1) as plain", [
    text.slice(0, 500),
  ]);
  const words: string[] = [];
  let joins = false;
  for (const word of found!.plain.split(" ").filter(Boolean)) {
    const sign = NO_SPACES.test(word);
    if (sign && joins) words.push(`${words.pop()} ${word}`);
    else words.push(word);
    joins = sign;
  }
  const some = [...new Set(words)].slice(0, 20);
  const exact = some.map((word, at) => {
    const parts = word.split(" ").map((part) => `'${part}'`);
    return parts.join(" <-> ") + (word.length > 2 || at === some.length - 1 ? ":*" : "");
  });
  const loose = await Promise.all(
    some.map(async (word, at) => {
      const most = mistakesIn(word);
      if (most === 0) return exact[at]!;
      const near = await sql<{ near: string }>("select search.near($1)", [word]);
      const good = near.filter((one) => apart(word, one.near) <= most);
      return [exact[at], ...good.map((one) => `'${one.near}'`)].join(" | ");
    }),
  );
  return { words: some, exact, loose };
}
