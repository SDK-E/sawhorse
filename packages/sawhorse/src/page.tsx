import { fields } from "@sdk-e/sawhorse-files/react";
import { Again } from "@sdk-e/sawhorse-people/react";
import { NotFound } from "@sdk-e/sawhorse-screens";
import {
  FieldKinds,
  Inside,
  VisitContext,
  type FieldKind,
  type Visit,
} from "@sdk-e/sawhorse-screens/live";
import { Fragment, StrictMode, type ComponentType, type ReactElement, type ReactNode } from "react";
import { match } from "./match.ts";
import { loadWords, translatorFor, splitPath, type WordsSource } from "./words.ts";

type Load<P> = () => Promise<{ default: ComponentType<P> }>;
export interface PageAt {
  path: string;
  load: Load<{ params: Record<string, string> }>;
  /** The project it belongs to, by its address. An add-on's has none, and no frame around it. */
  at?: string | undefined;
}
/** The pages of a project, and what stands around them. */
export interface Pages {
  pages: PageAt[];
  /** By the address of the project they belong to. */
  frames: Record<string, Load<{ children: ReactNode }> | undefined>;
  /** Kinds of field that add-ons bring. */
  kinds: Record<string, FieldKind>;
  /** The usual one first. */
  languages: readonly string[];
  words: readonly WordsSource[];
}

export function pageAt({ pages, languages }: Pages, address: string): PageAt | undefined {
  const plain = splitPath(address, languages).path;
  // Every link asks this, and a large project has hundreds of pages: most are ruled out by how they begin.
  const begins = `/${plain.split("/")[1]}`;
  // What is joined at "/" has two slashes in front.
  const isNear = (path: string) =>
    [begins, "/:"].some((start) => path.startsWith(start, path.startsWith("//") ? 1 : 0));
  return pages.find(({ path }) => isNear(path) && match(path, plain));
}

/** The page for an address that doesn't exist: the nearest `not-found.tsx`, in that folder or above it, else a plain one. Undefined where the development window stands. */
export function notFoundPageAt({ pages, languages }: Pages, address: string): PageAt | undefined {
  const plain = `${splitPath(address, languages).path}/`;
  if (/^\/(\/|_\w+\/)$/.test(plain)) return undefined;
  const near = pages.filter(({ path }) => {
    const [folder, more] = path.split("not-found");
    return more === "" && plain.startsWith(folder!);
  });
  const [found] = near.toSorted((a, b) => b.path.length - a.path.length);
  return (
    found ?? { path: "/not-found", at: "", load: async () => ({ default: () => <NotFound /> }) }
  );
}

/** Where a link leads: in a project joined at `/shop`, `/orders` means `/shop/orders` when it has such a page, and on a French page `/fr/shop/orders`. */
export const linksWithin =
  (all: Pages, at: string, language = "") =>
  (href: string): string => {
    if (!href.startsWith("/")) return href;
    const pageOf = (address: string) => pageAt(all, address.split(/[?#]/)[0]!);
    // Joined at "/" an address stays as it is: with two slashes it would be another computer's.
    const there = (at === "/" ? "" : at) + href.replace(/^\/(?=$|[?#])/, at === "/" ? "/" : "");
    const ours = pageOf(there)?.at === at ? there : href;
    const isPlain = !splitPath(ours, all.languages).language && pageOf(ours);
    return language && isPlain ? `/${language}${ours}`.replace(/(?<=.)\/$/, "") : ours;
  };

/** A page with its layouts around it. Server and browser both draw exactly this, or React would start over. */
export async function pageElement(
  all: Pages,
  page: PageAt,
  visit: Omit<Visit, "leads" | "say">,
): Promise<ReactElement> {
  const { languages } = all;
  const isOn = (at = "") => `${page.at ?? ""}/`.startsWith(`${at}/`);
  const spoken = [languages[0], visit.language];
  const needed = all.words.filter((one) => isOn(one.at) && spoken.includes(one.language));
  await loadWords(needed, languages);
  const { default: Here } = await page.load();
  const { language, path } = splitPath(visit.path, languages);
  let drawn = <Here key={visit.path + visit.search} params={match(page.path, path) ?? {}} />;
  const around = page.at === undefined ? [] : Object.keys(all.frames).filter((at) => isOn(at));
  for (const at of around.toSorted((a, b) => b.length - a.length)) {
    const Around = (await all.frames[at]?.())?.default ?? Fragment;
    drawn = <Around>{drawn}</Around>;
    if (at || language) drawn = <Inside leads={linksWithin(all, at, language)}>{drawn}</Inside>;
  }
  return (
    <StrictMode>
      <VisitContext
        value={{
          leads: linksWithin(all, "", language),
          say: translatorFor(visit.language),
          languages,
          over: <Again />,
          ...visit,
        }}
      >
        <FieldKinds value={{ ...fields, ...all.kinds }}>{drawn}</FieldKinds>
      </VisitContext>
    </StrictMode>
  );
}
