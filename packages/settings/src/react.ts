import { useState } from "react";
import { useAsk, useLanguage } from "sawhorse/react";
import { useNews } from "./asked.ts";
import type { Outcome } from "./may.ts";
import type { Setting, Text } from "./setting.ts";
import { fill, type Words } from "./words.ts";

const say = ([name, text]: [string, string]) => [name, (words?: Words) => fill(text, words)];
/** What a page gets of a file of settings: only what is public. A text is a function that takes its words: `say.hello({ name })`. What not everybody gets may be missing. */
export type Public<All> = {
  [K in keyof All as OpenOf<All[K]> extends true | "everybody" ? K : never]: InPage<All[K]>;
} & {
  [K in keyof All as OpenOf<All[K]> extends boolean | "everybody" ? never : K]?: InPage<All[K]>;
};
type OpenOf<One> =
  One extends Setting<any, any, infer Is> ? Is : One extends Outcome<any, infer Is> ? Is : false;
type InPage<One> =
  One extends Text<any, any>
    ? (words?: Words) => string
    : One extends Setting<infer T, any, any> | Outcome<infer T, any>
      ? T
      : never;

/**
 * The public settings and texts, for whoever looks, in the language of the page: nothing until they are
 * here, and new ones as soon as somebody changes them. `asks` is what only the page knows: `{ country: "FR" }`.
 * With names only those are sent: `useSettings<typeof all>({}, ["seats"])`.
 */
export function useSettings<All>(
  asks: Record<string, string> = {},
  only?: readonly (keyof Public<All>)[],
): Public<All> | undefined {
  const [next, setNext] = useState(0);
  const more = { language: useLanguage(), news: `${useNews(next)}` };
  const given = new URLSearchParams({ ...asks, ...(only && { only: only.join() }), ...more });
  const said = useAsk<Said>(`/api/settings/values?${given}`);
  if (!said) return undefined;
  if (said.next !== next) setNext(said.next);
  if (!put.has(said)) put.set(said, withWords(said));
  return put.get(said) as Public<All>;
}
/** Many parts of a page ask for the same. It is put together once, and all get the same. Beside the answer and not in it: the answer is sent along with the page. */
const put = new WeakMap<Said, object>();
/** In development, reading what this visitor doesn't get is said once: an empty place says nothing. */
function withWords({ values, texts, closed }: Said): object {
  const all = { ...values, ...Object.fromEntries(Object.entries(texts).map(say)) };
  if (!closed) return all;
  return new Proxy<Record<string, unknown>>(all, {
    get(from, name: string) {
      if (closed[name])
        console.error(`A page reads the setting "${name}", but it ${closed[name]}.`);
      delete closed[name];
      return from[name];
    },
  });
}
interface Said {
  /** Only in development: what this visitor doesn't get, and why. */
  closed?: Record<string, string>;
  values: object;
  texts: Record<string, string>;
  /** In how many milliseconds something changes by itself. */
  next: number;
}
