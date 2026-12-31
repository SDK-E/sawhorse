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

/** Makes the function that draws the pages of a project on the server. `ask` gets what a page wants to know, as this visitor. */
export const createDraw =
  (all: Pages): Draw =>
  async ({ pathname: path, search }, language, ask) => {
    const there = pageAt(all, path);
    const at = there ?? notFoundPageAt(all, path);
    if (!at) return undefined; // the window, in dev
    const asked = new Map<string, Promise<unknown>>();
    const known: Record<string, unknown> = {};
    let missing = !there || at.path.endsWith("/not-found");
    const learn = (address: string) => {
      const answer = ask(address).then(
        (said) => (known[address] = said),
        () => undefined, // the browser asks again, and says why not
      );
      asked.set(address, answer);
      return answer;
    };
    const visit = {
      path,
      search,
      language,
      known: (address: string) => use(asked.get(address) ?? learn(address)),
      miss: () => void (missing = true),
    };
    const page = await pageElement(all, at, visit);
    const { prelude } = await prerender(<div id="root">{page}</div>, { onError: () => {} });
    const text = await new Response(prelude).text();
    const body = text.indexOf('<div id="root">');
    return { head: text.slice(0, body), body: text.slice(body), known, missing };
  };
