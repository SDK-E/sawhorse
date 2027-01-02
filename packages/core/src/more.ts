import { SawhorseError } from "./error.ts";

/** How many a list gives when nobody says. */
export const USUAL = 100;
/** With each record of a page, so many of another at most, also when all of them were asked for. */
export const ALONG = 1000;
/** From here on a limit may have been a guess: big enough, one thought. */
const GUESS = 100;

/** How many to ask the database for: one more than wanted where somebody has to hear that there are more. */
export function wanted(limit: number | undefined, most = Infinity): number {
  if (limit === undefined) return USUAL + 1;
  if (!(Number.isInteger(limit) && limit >= 0) && limit !== Infinity)
    throw new SawhorseError("invalid_input", "A limit is a whole number, or Infinity.");
  return limit < GUESS ? limit : Math.min(limit, most) + 1;
}

const WHAT_TO_DO =
  "Say limit: Infinity for all of them, go through them with each(), or begin later with skip.";
const told = new Set<string>();

/**
 * What was wanted of them. That there are more is never passed over: who asked for more than may come gets an error. Where
 * nobody said how many, whoever still builds this learns it at once, and where people are the log says it.
 */
export function upToLimit<T>(name: string, rows: T[], limit?: number, most = Infinity): T[] {
  const end = Math.min(limit ?? USUAL, most);
  if (rows.length <= end) return rows;
  const words = `The model "${name}" has more than ${end} for this list.`;
  const wrong = (rest: string) => new SawhorseError("invalid_input", `${words} ${rest}`);
  if (limit !== undefined && limit > most) throw wrong("Ask for them in a list of their own.");
  if (limit === undefined && process.env["NODE_ENV"] !== "production") throw wrong(WHAT_TO_DO);
  if (!told.has(words)) console.warn(`${words} ${WHAT_TO_DO}`);
  told.add(words);
  return rows.slice(0, end);
}

/** From here on "all of them" is too much to hold at once without a thought. */
export const MANY = 1000;

/** Says once for each place that it was many, and where in the project it was asked. */
export function warnOfMany(name: string, many: number): void {
  const place = placeIn(new Error("here").stack);
  if (told.has(`${name}${place}`)) return;
  told.add(`${name}${place}`);
  console.warn(
    `all() brought ${many} records of the model "${name}" at once${place}. Go through them with each(), which holds 500 at a time, or show some with list({ limit }).`,
  );
}

/** So many milliseconds one question may take before the log names it. Whoever waits notices half a second. */
const SLOW = 500;

/** Says once for each question that it was slow, so that one finds it before people complain. Its values stay out. */
export function warnOfSlow(text: string, took: number): void {
  const words = text.replace(/\s+/g, " ").slice(0, 300);
  if (took < SLOW || told.has(words)) return;
  told.add(words);
  const helps = /^delete/i.test(words)
    ? "What belonged to it went too"
    : "An index in the model may help, or asking for less";
  console.warn(
    `A question to the database took ${Math.round(took)} ms${placeIn(new Error("here").stack)}. ${helps}: ${words}`,
  );
}

/** The first line of a stack that isn't of a package. */
function placeIn(stack = ""): string {
  const line = stack
    .split("\n")
    .slice(1)
    .find((one) => !/node_modules|node:|\/core\/(src|dist)\//.test(one));
  const place = line && /\(?([^\s()]+:\d+):\d+\)?$/.exec(line)?.[1];
  return place ? ` (${place})` : "";
}
