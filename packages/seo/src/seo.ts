import { SawhorseError, type AddOn } from "sawhorse";
import { feed, typeOf, type FeedOptions } from "./feed.ts";
import { modelOf, mustFit, type Host, type Named } from "./records.ts";
import { robots } from "./robots.ts";
import { sitemap, type Site } from "./sitemap.ts";

/** A model or its name, or only some of its records. */
export type WhichRecords = Named | { of: Named; where: object };
/** What is to be found, and what is not. */
export interface SeoOptions {
  /** Whose records fill the placeholder of a page: `{ "/recipes/:slug": "recipe" }`. Only what a guest may see is listed. */
  pages?: Readonly<Record<string, WhichRecords>>;
  /** `{ "/feed.xml": { of: "recipe", title: "New recipes", page: "/recipes/:slug" } }` */
  feeds?: Readonly<Record<string, FeedOptions>>;
  /** Where nobody should be led, with all below it: `["/write"]`. `["/"]` hides everything, for a copy one tries things on. */
  hide?: readonly string[];
  /** Robots that stay out, by the name they give: `["GPTBot"]`. */
  block?: readonly string[];
}

/** How long an answer is used again, in milliseconds. */
const FRESH = 300_000;
type Kept = Map<string, { until: number; text: Promise<string> }>;
/** The same for everybody, so it is only made once in a while. What went wrong is not kept. */
function once(kept: Kept, path: string, fresh: number, make: () => Promise<string>) {
  const had = kept.get(path);
  if (had && had.until > Date.now()) return had.text;
  const text = make();
  kept.set(path, { until: Date.now() + fresh, text });
  text.catch(() => kept.delete(path));
  return text;
}

const isBelow = (path: string, start: string): boolean =>
  `${path}/`.startsWith(start === "/" ? "/" : `${start}/`);

const typeAt = (path: string, feeds: object): string => {
  if (path in feeds) return typeOf(path);
  return path.endsWith(".txt") ? "text/plain" : "application/xml";
};

/** What is asked for, and how each is made. */
function answersOf(here: Host, options: SeoOptions, site: () => Site) {
  const feeds = Object.entries(options.feeds ?? {}).map(
    ([path, one]) => [path, () => feed(here, path, modelOf(here, one.of), one)] as const,
  );
  const all = new Map<string, () => Promise<string>>([
    ["/robots.txt", async () => robots(options, languagesOf(here), here.url)],
    ["/sitemap.xml", () => sitemap(site())],
    ...feeds,
  ]);
  return (path: string) => {
    const part = /^\/sitemap\/(\d+)\.xml$/.exec(path)?.[1];
    return part ? () => sitemap(site(), Number(part)) : all.get(path);
  };
}

/** Search engines find every page: `/sitemap.xml`, `/robots.txt` and the feeds are there and stay true by themselves. */
export const seo = (options: SeoOptions = {}): AddOn => ({
  name: "seo",
  begin: (here) => {
    const { pages = {}, feeds = {}, hide = [] } = options;
    const site = (): Site => ({
      here,
      isHidden: (path) => hide.some((start) => isBelow(path, start)),
      filled: Object.entries(pages).map(([path, said]) => {
        const { of, where } =
          typeof said === "object" && "of" in said ? said : { of: said, where: undefined };
        return { path, model: modelOf(here, of), where };
      }),
    });
    const kept: Kept = new Map();
    // While one builds, a change is seen at once.
    const fresh = here.show ? 0 : FRESH;
    const makerOf = answersOf(here, options, site);
    return {
      serves: [
        "/robots.txt",
        "/sitemap.xml",
        "/sitemap/:part{[0-9]+\\.xml}",
        ...Object.keys(feeds),
      ],
      answer: async ({ url }) => {
        const { pathname: path } = new URL(url);
        const make = makerOf(path);
        if (!make) throw new SawhorseError("not_found", "There is nothing at this address.");
        const headers = {
          "content-type": `${typeAt(path, feeds)}; charset=utf-8`,
          "cache-control": "public, max-age=300",
        };
        return new Response(await once(kept, path, fresh, make), { headers });
      },
      // Said at the start, not to the first robot that comes.
      ready: async () => {
        for (const { path, model } of site().filled) mustFit(path, model);
        for (const { of, page } of Object.values(feeds)) mustFit(page, modelOf(here, of));
      },
    };
  },
});

/** All languages that some page is in. */
const languagesOf = ({ pages }: Host): string[] => [
  ...new Set(pages().flatMap(({ languages }) => languages)),
];
