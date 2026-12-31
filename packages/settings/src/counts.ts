export type Whom = Readonly<Record<string, string | null | undefined>>;
/** A change somebody made, as the programs keep it: moments are numbers. */
export interface Line {
  id: string;
  setting: string;
  value: unknown;
  /** Back to how it came, in place of a value. */
  usual: boolean;
  /** For whom: `{"country":"FR"}`. Nothing in it: everybody. */
  whom: Whom;
  /** Only for so many in 100 people. */
  share: number | null;
  from: number;
  until: number;
  reason: string;
  by: string | null;
  back: boolean;
  /** The same for all changes for the same people. The newest of them counts. */
  scope: string;
  /** Why it can't count any more: the code has changed since. */
  unfit?: string | undefined;
}

/** Somebody's place among 100: another one for each setting, and always the same. Who is among 10 is also among 20. */
const placeOf = (text: string): number => {
  let sum = 0x811c9dc5;
  for (const sign of text) sum = Math.imul(sum ^ sign.codePointAt(0)!, 0x01000193) >>> 0;
  return ((sum ^ (sum >>> 15)) >>> 0) % 100;
};
const isFor = ({ whom, share, setting }: Line, asks: Whom): boolean =>
  Object.entries(whom).every(([name, one]) => asks[name] === one) &&
  (!share || (!!asks["person"] && placeOf(setting + asks["person"]) < share));

/** Each word further back in `by` weighs more than all before it. */
const weightOf = ({ whom, share }: Line, by: readonly string[]): number =>
  by.reduce((sum, name, at) => sum + (whom[name] ? 2 ** (at + 1) : 0), share ? 1 : 0);

/** Of the changes for the same people, newest first, the one that stands at a moment, unless it was taken back or is over. */
export const standing = (lines: readonly Line[], at: number): Line[] => {
  const seen = new Set<string>();
  return lines.filter(({ back, from, until, scope }) => {
    const stands = !back && from <= at && at < until && !seen.has(scope);
    if (stands) seen.add(scope);
    return stands;
  });
};

/** What counts for somebody at a moment, the one that wins first. */
export const counting = (lines: readonly Line[], by: readonly string[], asks: Whom, at: number) =>
  standing(
    lines.filter((line) => isFor(line, asks)),
    at,
  )
    .filter(({ usual, unfit }) => !usual && !unfit)
    .toSorted((one, two) => weightOf(two, by) - weightOf(one, by));
