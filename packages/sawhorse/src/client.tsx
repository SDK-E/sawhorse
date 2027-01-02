import { setReader, type Reader } from "@sdk-e/sawhorse-helpers";
import { words } from "@sdk-e/sawhorse-screens/live";
import { flushSync } from "react-dom";
import { createRoot, hydrateRoot } from "react-dom/client";
import { knownIn, prefetchPages, type Known } from "./prefetch.ts";
import { notFoundPageAt, pageAt, pageElement, type PageAt, type Pages } from "./page.tsx";
import { readerIn, translatorFor, splitPath } from "./words.ts";

/** Takes over the page that the server drew. From then on a link changes only the page: the layout, and what goes on in it, stays. Gives false when there is no page at this address. */
export async function mount(all: Pages, dev: boolean): Promise<boolean> {
  const place = document.getElementById("root")!;
  const { lang: language } = document.documentElement;
  words.say = (text) => translatorFor(language)(text);
  const drawing = drawingOf(all, language);
  let here = pageAt(all, location.pathname) ?? notFoundPageAt(all, location.pathname);
  if (!here) return false;
  const brought = knownIn(document, 0);
  const first = await drawing(here, location, brought);
  // The same page once more, for hours and days as they are at this place.
  const second = await drawing(here, location, brought);
  const arrive = asOnServer(language, brought.drawn);
  const old = place.firstChild;
  const named = document.querySelectorAll("title, meta[name]:not([name=viewport]), meta[property]");
  const typeAgain = typedIn(place);
  // Where server and browser differ, as in the time of another country, React draws the page anew. For a visitor that is no error.
  const quiet = dev ? {} : { onRecoverableError: () => {} };
  const root = old ? hydrateRoot(place, first, quiet) : createRoot(place);
  flushSync(() => root.render(first));
  if (old && !old.isConnected) for (const one of named) one.remove();
  if (arrive()) flushSync(() => root.render(second));
  typeAgain();
  void doAgain((window as { early?: () => Map<HTMLElement, string> }).early?.());
  sessionStorage.removeItem("again");

  const knownAt = prefetchPages((path) => {
    const next = pageAt(all, path);
    void next?.load().catch(() => {});
    return next?.at !== undefined;
  });
  // A browser from before 2026 has no `navigation`: there each page is loaded anew.
  globalThis.navigation?.addEventListener("navigate", (event) => {
    const url = new URL(event.destination.url);
    const next = pageAt(all, url.pathname);
    if (!isChange(event) || here?.at === undefined || next?.at === undefined) return;
    if ((splitPath(url.pathname, all.languages).language ?? language) !== language) return;
    const handler = async () => {
      here = next;
      const known = await knownAt(url.href);
      // Its script may be gone since a release. The address stands already, so loading it brings the new one.
      const drawn = await drawing(next, url, known).catch(() => location.reload());
      if (drawn && !event.signal.aborted) flushSync(() => root.render(drawn));
    };
    event.intercept({ handler });
  });
  return true;
}

const drawingOf =
  (all: Pages, language: string) =>
  (
    page: PageAt,
    { pathname: path, search }: Pick<Location, "pathname" | "search">,
    { drawn, ...known }: Known,
  ) =>
    pageElement(all, page, {
      path,
      search,
      known: (address) => known[address],
      drawn,
      zone: drawn?.zone,
      region: drawn?.region,
      language,
    });

/** A page begins with the hours and the moment the server drew it with, or React would start over. Gives the function that goes on with those of this place, and says whether the page had taken one of the others. */
function asOnServer(language: string, drawn: Partial<NonNullable<Known["drawn"]>> = {}) {
  const { at, zone = "UTC", region } = drawn;
  let wasAsked = false;
  const given = (value: string): string => ((wasAsked = true), value);
  const begins: Reader = {
    ...readerIn(language, region),
    get zone() {
      return given(zone);
    },
    get drawn() {
      return given(new Date(at!).toISOString());
    },
  };
  if (at !== undefined) setReader(() => begins);
  return (): boolean => {
    setReader(() => readerIn(language, region));
    return wasAsked;
  };
}

/** Keeps what somebody typed before the script had loaded, because React empties the fields. Gives the function that puts it back. */
function typedIn(place: HTMLElement): () => void {
  const fields = "textarea, input:not([type=checkbox], [type=radio], [type=file])";
  const all = () => [...place.querySelectorAll<HTMLInputElement>(fields)];
  const typed = all().map(({ value, defaultValue }) => (value === defaultValue ? "" : value));
  return () => {
    for (const [i, field] of all().entries()) {
      if (!typed[i]) continue;
      const { set } = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value")!;
      field.value = ""; // React may have kept the words without telling the page
      set!.call(field, typed[i]); // not `field.value =`, which React takes for its own
      field.dispatchEvent(new Event("input", { bubbles: true }));
    }
  };
}

/** Does what somebody pressed, sent or chose before the script had loaded, as long as it is still on the page. `EARLY` in html.ts kept it. */
async function doAgain(early: Iterable<[HTMLElement, string]> = []): Promise<void> {
  for (const [one, value] of early) {
    await new Promise((go) => setTimeout(go)); // what came before it is on the page first
    if (!one.isConnected) continue;
    if (one instanceof HTMLSelectElement) one.value = value;
    if (one instanceof HTMLFormElement) one.requestSubmit();
    else if (one.matches("select, [type=file]"))
      one.dispatchEvent(new Event("change", { bubbles: true }));
    else one.click();
  }
}

/** Whether we change the page ourselves: for a link, and for back and forward. When a script sets `location`, as after signing in, the browser loads the page anew. */
const isChange = (event: NavigateEvent): boolean =>
  event.canIntercept &&
  !event.hashChange &&
  !event.formData &&
  event.downloadRequest === null &&
  event.navigationType !== "reload" &&
  // Not `userInitiated`: Safari 26 has it the wrong way round.
  (!!event.sourceElement || event.info === "page" || event.navigationType === "traverse");
