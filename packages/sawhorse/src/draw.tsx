import { use } from "react";
import { prerender } from "react-dom/static";
import { notFoundPageAt, pageAt, pageElement, type Pages } from "./page.tsx";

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
) => Promise<Drawing | undefined>;

/** What the last drawing of an address asked for. A page learns its questions one after the other: the next drawing asks them all at once. */
const askedBefore = new Map<string, string[]>();

/** Makes the function that draws the pages of a project on the server. `ask` gets what a page wants to know, as this visitor. */
export const createDraw =
  (all: Pages): Draw =>
  async ({ pathname: path, search }, language, ask) => {
    const there = pageAt(all, path);
    const at = there ?? notFoundPageAt(all, path);
    if (!at) return undefined; // the window, in dev
    const asked: Record<string, Promise<unknown>> = {};
    const known: Record<string, unknown> = {};
    let missing = !there || at.path.endsWith("/not-found");
    // Refused: the browser asks again, and says why not.
    const learn = (address: string) => (asked[address] ??= ask(address).catch(() => undefined));
    askedBefore.get(path + search)?.forEach(learn);
    const visit = {
      path,
      search,
      language,
      known: (address: string) => (known[address] = use(learn(address))),
      miss: () => void (missing = true),
    };
    const page = await pageElement(all, at, visit);
    const { prelude } = await prerender(<div id="root">{page}</div>, { onError: () => {} });
    const text = await new Response(prelude).text();
    if (askedBefore.size > 500) askedBefore.clear();
    askedBefore.set(path + search, Object.keys(known));
    const body = text.indexOf('<div id="root">');
    return { head: text.slice(0, body), body: text.slice(body), known, missing };
  };
