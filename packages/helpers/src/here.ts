/** Who reads: their language, and where they are. */
export interface Reader {
  /** `"fr"`, `"pt-BR"`. */
  language?: string | undefined;
  /** `"Europe/Paris"`. */
  zone?: string | undefined;
  /** When the page was drawn on the server, so that the browser begins with the same. Left out: it is now. */
  drawn?: string | undefined;
  /** What the project's words say for a sentence, or its forms: `{ one: "{0} place", other: "{0} places" }`. */
  words?: ((sentence: string) => string | Readonly<Record<string, string>> | undefined) | undefined;
  /** The language that the sentences in the code are written in. Left out: English. */
  written?: string | undefined;
}

const PLACE = Symbol.for("sawhorse.reader");
const browser = (): Reader =>
  typeof document === "undefined"
    ? {}
    : { language: document.documentElement.lang || navigator.language };
/** In one place for all copies of this package, such as the one of a built server and the one in `node_modules`. */
const shared = globalThis as { [PLACE]?: () => Reader };
const ask = (): Reader => (shared[PLACE] ?? browser)();

/**
 * Says how the helpers find out who reads. The framework does it, so that nobody passes a language along.
 * Where it gives nothing, the one that was said before is asked.
 * @example setReader(() => ({ language: "en", zone: "UTC" }))
 */
export function setReader(reader: () => Reader | undefined): void {
  const before = shared[PLACE] ?? browser;
  shared[PLACE] = () => reader() ?? before();
}
export const readerNow = (): Reader => ask();
export const languageOf = (given?: Reader): string => given?.language ?? ask().language ?? "en";
/** Left out: that of the browser, and on a server UTC. */
export const zoneOf = (given?: Reader): string | undefined =>
  given?.zone ?? ask().zone ?? (typeof document === "undefined" ? "UTC" : undefined);

const made = new Map<string, unknown>();
/** To make one takes a hundred times longer than to use it, so each is made once. */
export function once<T>(
  kind: new (language: string, how: never) => T,
  language: string,
  how: object,
): T {
  const key = `${kind.name} ${language} ${JSON.stringify(how)}`;
  if (!made.has(key)) {
    if (made.size > 500) made.clear();
    made.set(key, new kind(language, how as never));
  }
  return made.get(key) as T;
}
