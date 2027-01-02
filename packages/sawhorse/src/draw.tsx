import { prerender } from "react-dom/static";
import { notFoundPageAt, pageAt, pageElement, type Pages } from "./page.tsx";
import { readBy, type Clock } from "./reader.ts";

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
  /** Stands for this visitor. */
  who: string,
  /** When the page was asked for. */
  clock: Clock,
  /** "light" or "dark", if the visitor chose. */
  shade?: string,
) => Promise<Drawing | undefined>;

/** What one page may ask for while it is drawn. One that never comes to an end, such as two folders each inside the other, would keep the server busy for good. */
const MOST = 300;
/** How often a page is drawn until all is there. Each time is for what is made from the answers before. */
const DEEPEST = 40;
/** How many of a page's questions are on their way at once. More would leave fewer lines to the database for everybody else. */
const AT_ONCE = 4;
/** Made from something that isn't there yet, such as `/api/orders/undefined`. */
const HALF = /(?:[/=]|%22)(?:undefined|null|NaN)(?=[/&]|%22|$)/;

/** Two visitors asked the same, so nobody's own things stand in it. */
const ANYBODY = "";
/**
 * What each address asked for the last times, and who did. Asked ahead, it lets a page be drawn once instead of twice: what the same
 * visitor asked, or what any two did. Never what only somebody else asked, and no actions of others, because those leave a trace.
 */
function memory() {
  const pages = new Map<string, Map<string, string>>();
  return {
    ahead: (page: string, who: string) =>
      [...(pages.get(page) ?? [])]
        .filter(([, by]) => by === who || by === ANYBODY)
        .map(([at]) => at),
    keep(page: string, who: string, ahead: string[], known: object) {
      const asked = pages.get(page) ?? new Map<string, string>();
      for (const address of ahead) if (!(address in known)) asked.delete(address);
      for (const address of Object.keys(known)) {
        const isShared =
          (asked.get(address) ?? who) !== who && !address.startsWith("/api/actions/");
        asked.set(address, isShared ? ANYBODY : who);
      }
      pages.delete(page);
      if (asked.size <= MOST) pages.set(page, asked);
      if (pages.size > MOST) pages.delete(pages.keys().next().value!);
    },
  };
}

/**
 * Draws without waiting for an answer, asks side by side for all that was missing, and draws again until nothing is: once for
 * what was asked `ahead`, twice for other pages, and once more for what is made from an answer. Only the last round counts.
 */
async function inRounds(
  ask: (address: string) => Promise<unknown>,
  ahead: string[],
  drawOnce: (know: (address: string) => unknown) => Promise<string>,
) {
  const said = new Map<string, unknown>();
  const askAll = async (addresses: string[]) => {
    const next = addresses.values();
    const askNext = async () => {
      // Refused: the browser asks again, and says why not.
      for (const address of next) said.set(address, await ask(address).catch(() => undefined));
    };
    await Promise.all(Array.from({ length: AT_ONCE }, askNext));
  };
  await askAll(ahead);
  for (let round = 1; ; round++) {
    const known: Record<string, unknown> = {};
    const wanted = new Set<string>();
    const isTooMuch = () => round > DEEPEST || wanted.size + said.size > MOST;
    const html = await drawOnce((address) => {
      if (said.has(address)) return (known[address] = said.get(address));
      wanted.add(address);
      if (isTooMuch())
        throw new Error(
          `it asks for more and more while it is drawn, the last was ${address}. If that is the time, take useNow() or useToday(), which stand still`,
        );
      return undefined;
    }).catch((error: Error) => {
      // It may only have met something that wasn't there yet.
      if (wanted.size === 0 || isTooMuch()) throw error;
      return undefined;
    });
    if (html !== undefined && wanted.size === 0) return { html, known };
    const whole = [...wanted].filter((address) => !HALF.test(address));
    await askAll(whole.length > 0 ? whole : [...wanted]);
  }
}

/** Makes the function that draws the pages of a project on the server. `ask` gets what a page wants to know, as this visitor. */
export const createDraw =
  (all: Pages, before = memory()): Draw =>
  async ({ pathname: path, search }, language, ask, who, clock, shade) => {
    const there = pageAt(all, path);
    const at = there ?? notFoundPageAt(all, path);
    if (!at) return undefined; // the window, in dev
    let missing = false;
    const ahead = before.ahead(path + search, who);
    const { known, html } = await inRounds(ask, ahead, async (know) => {
      missing = !there || at.path.endsWith("/not-found");
      const visit = {
        path,
        search,
        language,
        shade,
        zone: clock.zone,
        region: clock.region,
        known: know,
        miss: () => void (missing = true),
      };
      return readBy(language, clock, async () => {
        const page = await pageElement(all, at, visit);
        const { prelude } = await prerender(<div id="root">{page}</div>, { onError: () => {} });
        return new Response(prelude).text();
      });
    });
    before.keep(path + search, who, ahead, known);
    const body = html.indexOf('<div id="root">');
    return { head: html.slice(0, body), body: html.slice(body), known, missing };
  };
