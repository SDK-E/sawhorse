/** What a page asked for while the server drew it, by address. */
export type Known = Record<string, unknown>;

/** Lets the server draw a page and takes the answers it wrote into it. Gives up after a second. */
const fetchKnown = async (href: string): Promise<Known> => {
  const text = await (await fetch(href, { signal: AbortSignal.timeout(1000) })).text();
  const page = new DOMParser().parseFromString(text, "text/html");
  return JSON.parse(page.getElementById("known")?.textContent ?? "{}");
};

/** Asks for a page as soon as somebody points at its link, so that it is there when they press. */
export function prefetchPages(isOurs: (path: string) => boolean): (href: string) => Promise<Known> {
  let last: { href: string; known: Promise<Known> } | undefined;
  const reach = (href: string) => {
    if (last?.href === href) return last.known;
    last = { href, known: fetchKnown(href).catch(() => ({})) };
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
