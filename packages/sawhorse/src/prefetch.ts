import type { Drawn } from "@sdk-e/sawhorse-screens/live";

/** What a page asked for while the server drew it, by address, and when that was. */
export interface Known {
  [address: string]: unknown;
  drawn?: Drawn & { region?: string };
}
export const knownIn = (page: Document, asked: number): Known => {
  const { drawn, ...known } = JSON.parse(page.getElementById("known")?.textContent ?? "{}");
  return { ...known, ...(drawn && { drawn: { ...drawn, asked } }) };
};
/** So long a page that was fetched for somebody who pointed at its link is as good as new, in milliseconds. */
const YOUNG = 10_000;

/** Lets the server draw a page and takes the answers it wrote into it. Gives up after a second. */
const fetchKnown = async (href: string): Promise<Known> => {
  const asked = performance.now();
  const text = await (await fetch(href, { signal: AbortSignal.timeout(1000) })).text();
  return knownIn(new DOMParser().parseFromString(text, "text/html"), asked);
};

/** Asks for a page as soon as somebody points at its link, so that it is there when they press. */
export function prefetchPages(isOurs: (path: string) => boolean): (href: string) => Promise<Known> {
  let last: { href: string; asked: number; known: Promise<Known> } | undefined;
  const reach = (href: string) => {
    const asked = performance.now();
    if (last?.href === href && asked - last.asked < YOUNG) return last.known;
    last = { href, asked, known: fetchKnown(href).catch(() => ({})) };
    return last.known;
  };
  for (const reached of ["pointerover", "focusin"])
    document.addEventListener(reached, ({ target }) => {
      const link = (target as Element).closest?.<HTMLAnchorElement>("a[href]:not([download])");
      if (!link || link.origin !== location.origin || link.pathname === location.pathname) return;
      if (isOurs(link.pathname)) void reach(link.href);
    });
  return (href) => {
    const known = reach(href);
    last = undefined; // coming back asks anew
    return known;
  };
}
