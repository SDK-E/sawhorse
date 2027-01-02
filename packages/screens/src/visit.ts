import { createContext, type ReactNode } from "react";

/** About the answers a page was drawn with. */
export interface Drawn {
  /** When it was drawn, by the clock of the server. */
  at: number;
  /** In which time zone. Without it: UTC. */
  zone?: string;
  /** When the browser asked for the page, by `performance.now()`. */
  asked: number;
  /** Which models an answer was made from, by its address. Left out where it is only the one that was asked for. */
  from: Readonly<Record<string, string>>;
}
/** Where a page is drawn, and for whom. On a server the project says it: there is no `location` and no `document`. */
export interface Visit {
  path: string;
  /** The clock the first drawing goes by, before the browser says where its own stands. Without it: UTC. */
  zone?: string | undefined;
  /** What stands after it, from the question mark on: `?town=Lyon`. */
  search: string;
  language: string;
  /** How they write dates and numbers where the reader lives: `en-GB`. Without it, as the language does. */
  region?: string | undefined;
  /** "light" or "dark", if the visitor chose. Only a server has to say it. */
  shade?: string | undefined;
  /** On top of every page, in its look: a sheet that may have to open anywhere. */
  over?: ReactNode;
  /** What an address answers, if the server asked it to draw this page. */
  known: (address: string) => unknown;
  /** With it a page that is opened doesn't ask once more for what it knows. */
  drawn?: Drawn | undefined;
  /** Where a link leads: `/orders` of a project that stands at `/shop` in another one is `/shop/orders`. */
  leads: (href: string) => string;
  /** The languages one may choose from. */
  languages?: readonly string[] | undefined;
  /** An English sentence of the framework in the language of the page. */
  say: (text: string) => string;
  /** There is nothing at this address. */
  miss?: () => void;
}
/** The same for what is said outside a page, such as a refusal. A browser has one language at a time. */
export const words = {
  say: (text: string): string => text,
  /** Lets somebody sign in once more, for something grave. False: they didn't. */
  again: async (): Promise<boolean> => false,
};
export const VisitContext = createContext<Visit>({
  get path() {
    return globalThis.location?.pathname ?? "";
  },
  get search() {
    return globalThis.location?.search ?? "";
  },
  get language() {
    return globalThis.document?.documentElement.lang || "en";
  },
  known: () => undefined,
  leads: (href) => href,
  say: (text) => words.say(text),
});
