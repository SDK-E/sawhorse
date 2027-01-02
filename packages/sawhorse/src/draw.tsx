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
  /** When the page was asked for. */
  at: number,
) => Promise<Drawing | undefined>;

/** What one page may ask for while it is drawn. One that never comes to an end, such as two folders each inside the other, would keep the server busy for good. */
const MOST = 300;
/** How many of a page's questions are on their way at once. More would leave fewer lines to the database for everybody else. */
const AT_ONCE = 4;
/** Made from something that isn't there yet, such as `/api/orders/undefined`. */
const HALF = /(?:[/=]|%22)(?:undefined|null|NaN)(?=[/&]|%22|$)/;

/**
 * Draws without waiting for an answer, asks side by side for all that was missing, and draws again until nothing is: twice for most
 * pages, and once more for what is made from an answer. Only the last round counts.
 */
async function inRounds(
  ask: (address: string) => Promise<unknown>,
  drawOnce: (know: (address: string) => unknown) => Promise<string>,
) {
  const said = new Map<string, unknown>();
  for (;;) {
    const known: Record<string, unknown> = {};
    const wanted = new Set<string>();
    const isTooMuch = () => wanted.size + said.size > MOST;
    const html = await drawOnce((address) => {
      if (said.has(address)) return (known[address] = said.get(address));
      wanted.add(address);
      if (isTooMuch())
        throw new Error(
          `while it was drawn it asked for more than ${MOST} things, the last was ${address}`,
        );
      return undefined;
    }).catch((error: Error) => {
      // It may only have met something that wasn't there yet.
      if (wanted.size === 0 || isTooMuch()) throw error;
      return undefined;
    });
    if (html !== undefined && wanted.size === 0) return { html, known };
    const whole = [...wanted].filter((address) => !HALF.test(address));
    const next = (whole.length > 0 ? whole : [...wanted]).values();
    const askNext = async () => {
      // Refused: the browser asks again, and says why not.
      for (const address of next) said.set(address, await ask(address).catch(() => undefined));
    };
    await Promise.all(Array.from({ length: AT_ONCE }, askNext));
  }
}

/** Makes the function that draws the pages of a project on the server. `ask` gets what a page wants to know, as this visitor. */
export const createDraw =
  (all: Pages): Draw =>
  async ({ pathname: path, search }, language, ask, began) => {
    const there = pageAt(all, path);
    const at = there ?? notFoundPageAt(all, path);
    if (!at) return undefined; // the window, in dev
    let missing = false;
    const { known, html } = await inRounds(ask, async (know) => {
      missing = !there || at.path.endsWith("/not-found");
      const visit = { path, search, language, known: know, miss: () => void (missing = true) };
      return readBy(language, began, async () => {
        const page = await pageElement(all, at, visit);
        const { prelude } = await prerender(<div id="root">{page}</div>, { onError: () => {} });
        return new Response(prelude).text();
      });
    });
    const body = html.indexOf('<div id="root">');
    return { head: html.slice(0, body), body: html.slice(body), known, missing };
  };
