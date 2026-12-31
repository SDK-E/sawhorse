import type { Model } from "sawhorse";
import { useEffect, useState } from "react";
import { ask, useList } from "sawhorse/react";

const CHANGE = { name: "setting-change", list: async () => [] };
/** A number that moves as soon as a setting changed, and in `next` milliseconds. Who may not change them gets no lines, but hears that there is something new. */
export function useNews(next = 0): number {
  const { rows } = useList(CHANGE as unknown as Model);
  const [{ seen, news }, set] = useState({ seen: rows, news: 0 });
  const more = () => set({ seen: rows, news: news + 1 });
  if (seen !== rows) more();
  useEffect(() => {
    const clock = next > 0 && setTimeout(more, Math.min(next, 2 ** 31 - 1));
    return () => clearTimeout(clock || undefined);
  }, [next]);
  return news;
}

/** An answer of the server, or why there is none. Asked again as soon as a setting changed. */
export function useAsked<T>(path: string): { value?: T; error?: Error } {
  const news = useNews();
  const [said, setSaid] = useState<{ value?: T; error?: Error }>({});
  useEffect(() => {
    let here = true;
    ask<T>(path).then(
      (value) => here && setSaid({ value }),
      (error: Error) => here && setSaid((before) => ({ ...before, error })),
    );
    return () => void (here = false);
  }, [path, news]);
  return said;
}
