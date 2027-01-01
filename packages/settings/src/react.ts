import { useState } from "react";
import { useAsk, useLanguage } from "sawhorse/react";
import { useNews } from "./asked.ts";
import type { Setting, Text } from "./setting.ts";
import { fill, type Words } from "./words.ts";

const say = ([name, text]: [string, string]) => [name, (words?: Words) => fill(text, words)];
/** What a page gets of a file of settings: only those that are public. A text is a function that takes its words: `say.hello({ name })`. */
export type Public<All> = {
  [K in keyof All as All[K] extends Setting<any, any, true> ? K : never]: All[K] extends Text<
    any,
    any
  >
    ? (words?: Words) => string
    : All[K] extends Setting<infer T, any, any>
      ? T
      : never;
};

/**
 * The public settings and texts, for whoever looks, in the language of the page: nothing until they are
 * here, and new ones as soon as somebody changes them. `asks` is what only the page knows: `{ country: "FR" }`.
 */
export function useSettings<All>(asks: Record<string, string> = {}): Public<All> | undefined {
  const [next, setNext] = useState(0);
  const given = new URLSearchParams({ ...asks, language: useLanguage(), news: `${useNews(next)}` });
  const said = useAsk<Said & { all?: object }>(`/api/settings/values?${given}`);
  if (!said) return undefined;
  if (said.next !== next) setNext(said.next);
  // Many parts of a page ask for the same. It is put together once, and all get the same.
  said.all ??= { ...said.values, ...Object.fromEntries(Object.entries(said.texts).map(say)) };
  return said.all as Public<All>;
}
interface Said {
  values: object;
  texts: Record<string, string>;
  /** In how many milliseconds something changes by itself. */
  next: number;
}
