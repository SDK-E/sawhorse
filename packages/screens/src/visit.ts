import { createContext, type ReactNode } from "react";

/** Where a page is drawn, and for whom. On a server the project says it: there is no `location` and no `document`. */
export interface Visit {
  path: string;
  /** What stands after it, from the question mark on: `?town=Lyon`. */
  search: string;
  language: string;
  /** On top of every page, in its look: a sheet that may have to open anywhere. */
  over?: ReactNode;
  /** What an address answers, if the server asked it to draw this page. */
  known: (address: string) => unknown;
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
