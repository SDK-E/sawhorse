import { use } from "react";
import { prerender } from "react-dom/static";
import { notFoundPageAt, pageAt, pageElement, type Pages } from "./page.tsx";
import { readBy } from "./reader.ts";

/** A page as HTML, so that a search engine or a slow phone sees it before any script runs. */
export interface Drawing {
  /** The title, the description and the look: what belongs in `<head>`. */
  head: string;
  body: string;
  /** What the page asked for while it was drawn, by address. The browser starts with these answers instead of asking again. */
  known: Record<string, unknown>;
  missing: boolean;
}
export type Draw = (
  url: URL,
  language: string,
  ask: (address: string) => Promise<unknown>,
  /** Stands for this visitor on this address. */
  visit: string,
  /** When the page was asked for. */
  at: number,
) => Promise<Drawing | undefined>;

/** The lists a visitor's page asked for the last time. It learns of them one after the other: the next time it asks for all at once. Never somebody else's, and no actions, because those leave a trace. */
const askedBefore = new Map<string, string[]>();

/** What one page may ask for while it is drawn. One that never comes to an end, such as two folders each inside the other, would keep the server busy for good. */
const MOST = 300;

/** Makes the function that draws the pages of a project on the server. `ask` gets what a page wants to know, as this visitor. */
export const createDraw =
  (all: Pages): Draw =>
  async ({ pathname: path, search }, language, ask, mine, began) => {
    const there = pageAt(all, path);
    const at = there ?? notFoundPageAt(all, path);
    if (!at) return undefined; // the window, in dev
    const asked: Record<string, Promise<unknown>> = {};
    const known: Record<string, unknown> = {};
    let missing = !there || at.path.endsWith("/not-found");
    // Refused: the browser asks again, and says why not.
    const learn = (address: string) => {
      if (!(address in asked) && Object.keys(asked).length >= MOST)
        throw new Error(
          `while it was drawn it asked for more than ${MOST} things, the last was ${address}`,
        );
      return (asked[address] ??= ask(address).catch(() => undefined));
    };
    askedBefore.get(mine)?.forEach(learn);
    const visit = {
      path,
      search,
      language,
      known: (address: string) => (known[address] = use(learn(address))),
      miss: () => void (missing = true),
    };
    const { prelude } = await readBy(language, began, async () => {
      const page = await pageElement(all, at, visit);
      return prerender(<div id="root">{page}</div>, { onError: () => {} });
    });
    const text = await new Response(prelude).text();
    if (askedBefore.size > 1000) askedBefore.delete(askedBefore.keys().next().value!);
    const lists = Object.keys(known).filter((one) => one.startsWith("/api/models/"));
    askedBefore.set(mine, lists);
    const body = text.indexOf('<div id="root">');
    return { head: text.slice(0, body), body: text.slice(body), known, missing };
  };
