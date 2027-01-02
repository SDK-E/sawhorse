import type { Line, Whom } from "./counts.ts";

/** Who gets it in a page, in the words models have for it. `true` is everybody, guests too. With several, one is enough. */
export type Reader = "everybody" | "signed-in" | `role:${string}`;
export type Open = boolean | Reader | readonly Reader[];
/** All who may read it, as a list. */
export const readersOf = (open: Open = false): readonly Reader[] =>
  [open === true ? "everybody" : open || []].flat() as Reader[];

/** What a page needs of settings that it doesn't get: the server works it out. */
export interface Outcome<T = unknown, Public extends Open = Open> {
  name: string;
  get: (asks: Whom) => T;
  options: { public: Public };
  lines?: readonly Line[] | undefined;
}
/** Stands among the settings, and a page reads it like one: `outcome(() => cards.get() && !practice.get(), { public: true })`. `asks` has `who`, and what the page said. */
export const outcome = <T, const Public extends Open>(
  get: (asks: Whom) => T,
  options: { public: Public },
): Outcome<T, Public> => ({ name: "", get, options });
