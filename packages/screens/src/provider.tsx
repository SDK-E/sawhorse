import {
  createContext,
  useContext,
  useId,
  useMemo,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import { I18nProvider, RouterProvider, useLocale } from "react-aria-components";
import { inWords, type UiStrings } from "./strings.ts";
import { styles } from "./styles.ts";
import { cssOf, type Theme } from "./theme.ts";
import { VisitContext, type Visit } from "./visit.ts";

export interface ThemeProviderProps {
  /** Your own look. Without it: the plain one. */
  theme?: Theme;
  /** Without it, as the device is set. */
  dark?: boolean;
  /** As in `fr` or `ar-EG`. Without it: the language of the page. It writes the dates and numbers, and decides the side one reads from. */
  locale?: string;
  /** The words the parts say themselves, where they differ from English. */
  strings?: Partial<UiStrings>;
  children: ReactNode;
}

interface Context {
  theme: Theme;
  strings: UiStrings;
  /** Where what lies over the page is put, so that it keeps the look. */
  place: HTMLElement | null;
}
const ThemeContext = createContext<Context | null>(null);

/** The theme around here, for a part of your own. */
export function useTheme(): Context {
  const context = useContext(ThemeContext);
  if (!context) throw new Error("This part stands outside ThemeProvider. Page brings one.");
  return context;
}
/** The language of the page, for words of your own. */
export const useLanguage = (): string => useContext(VisitContext).language;
/** The path of the page, such as `/orders/7`, also while the server draws it: `location` isn't there yet. */
export const usePath = (): string => useContext(VisitContext).path;
/** What stands after the question mark, also while the server draws the page: `useSearchParams().get("town")`. */
export function useSearchParams(): URLSearchParams {
  const { search } = useContext(VisitContext);
  return useMemo(() => new URLSearchParams(search), [search]);
}
/** The words of the parts, also outside a page. */
export function useStrings(): UiStrings {
  const { say } = useContext(VisitContext);
  return useContext(ThemeContext)?.strings ?? inWords(say);
}
/** Says an English sentence of the framework in the language of the page. */
export const useSay = (): Visit["say"] => useContext(VisitContext).say;
export const useHasTheme = (): boolean => useContext(ThemeContext) !== null;

const plain: Theme = {};
/** By a name of its own, so that the project may change the page and keep what goes on around it. `location.assign` loads anew. */
const open = (href: string): void =>
  globalThis.navigation ? void navigation.navigate(href, { info: "page" }) : location.assign(href);

/** The look, the language and the size of letters for all in it. */
export function ThemeProvider(props: ThemeProviderProps) {
  const { language, leads } = useContext(VisitContext);
  const { locale = language, ...rest } = props;
  return (
    <I18nProvider locale={locale}>
      <RouterProvider navigate={(href) => open(leads(href))} useHref={leads}>
        <Themed {...rest} />
      </RouterProvider>
    </I18nProvider>
  );
}
/** Around the pages of a project that stands inside another. */
export const Inside = ({ leads, children }: Pick<Visit, "leads"> & { children: ReactNode }) => (
  <VisitContext value={{ ...useContext(VisitContext), leads }}>
    <RouterProvider navigate={(href) => open(leads(href))} useHref={leads}>
      {children}
    </RouterProvider>
  </VisitContext>
);
/** `<a>` as those pages write it. */
export const Anchor = ({ href, ...rest }: ComponentProps<"a">) => (
  <a {...rest} href={href && useContext(VisitContext).leads(href)} />
);

function Themed(props: Omit<ThemeProviderProps, "locale">) {
  const { theme = plain, dark, strings, children } = props;
  const id = useId();
  const { locale, direction } = useLocale();
  const [place, setPlace] = useState<HTMLElement | null>(null);
  const { say, over } = useContext(VisitContext);
  const isFirst = !useHasTheme();
  const context = useMemo(
    () => ({ theme, place, strings: { ...inWords(say), ...strings } }),
    [theme, place, strings, say],
  );
  return (
    <ThemeContext value={context}>
      <style href="s-parts" precedence="default">
        {styles}
      </style>
      <style>{cssOf(theme, `[data-theme="${id}"]`, dark)}</style>
      <div ref={setPlace} className="s-theme" data-theme={id} lang={locale} dir={direction}>
        {children}
        {isFirst && over}
      </div>
    </ThemeContext>
  );
}
