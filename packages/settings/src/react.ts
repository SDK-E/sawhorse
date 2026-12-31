import { useState } from "react";
import { useAsk, useLanguage } from "sawhorse/react";
import { useNews } from "./asked.ts";
import type { Setting, Text } from "./setting.ts";
import { fill, type Words } from "./words.ts";

const say = (text: string) => (words?: Words) => fill(text, words);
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
  const news = String(useNews(next));
  const given = new URLSearchParams({ ...asks, language: useLanguage(), news });
  const said = useAsk<Said>(`/api/settings/values?${given}`);
  if (!said) return undefined;
  if (said.next !== next) setNext(said.next);
  const texts = Object.entries(said.texts).map(([name, text]) => [name, say(text)]);
  return { ...said.values, ...Object.fromEntries(texts) } as Public<All>;
}
interface Said {
  values: object;
  texts: Record<string, string>;
  /** In how many milliseconds something changes by itself. */
  next: number;
}
