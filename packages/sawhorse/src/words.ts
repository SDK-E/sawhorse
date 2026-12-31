/** The words of a project in one language, as `src/words/fr.ts` gives them. */
export type Words = object;
/** One file of words. */
export interface WordsSource {
  language: string;
  /** Its folder: the files in one folder say the same in different languages. Undefined for `fr.json`, which has whole sentences: `{ "Sign in": "Se connecter" }`. */
  folder?: string | undefined;
  load: () => Promise<{ default: Words }>;
}

/** The languages of the project, the usual one first. */
export let spoken: readonly string[] = ["en"];
/** By folder, and then by language. */
const folders = new Map<string, Record<string, Words>>();
/** From the words in one language to the same words in all. */
const siblings = new Map<Words, Record<string, Words>>();
/** By language: each English sentence with its translation. */
const sentences = new Map<string, Record<string, string>>();
const translators = new Map<string, (text: string) => string>();
const loaded = new WeakSet<WordsSource>();

/** Loads the words of a project, once each. `only` are the languages needed now; the browser needs two at most. */
export async function loadWords(
  all: readonly WordsSource[],
  languages: readonly string[] = ["en"],
  only = languages,
): Promise<void> {
  spoken = languages;
  for (const one of all.filter((at) => only.includes(at.language) && !loaded.has(at))) {
    const { language, folder } = one;
    const { default: words } = await one.load();
    loaded.add(one);
    if (folder) {
      const same = folders.get(folder) ?? {};
      folders.set(folder, same);
      siblings.set((same[language] = words), same);
    } else {
      sentences.set(language, { ...sentences.get(language), ...words });
      translators.delete(language);
    }
  }
}

/** The same words in this language. What it lacks stays as it is. */
export const wordsIn = <W extends Words>(words: W, language: string): W => ({
  ...words,
  ...siblings.get(words)?.[language],
});

/** The function that turns an English sentence into this language. A sentence nobody translated stays English. */
export function translatorFor(language = spoken[0]!): (text: string) => string {
  const made = translators.get(language) ?? translator(sentences.get(language) ?? {});
  translators.set(language, made);
  return made;
}

/** Translates with a list of sentences. `{0}` stands for what changes: `{ "{0} letters left": "Encore {0} lettres" }`. */
export function translator(all: Readonly<Record<string, string>>): (text: string) => string {
  const open = Object.entries(all).flatMap(([english, theirs]) => {
    if (!english.includes("{0}")) return [];
    const plain = english.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{\d\}/g, "(.+?)");
    return [{ shape: new RegExp(`^${plain}$`, "s"), theirs }];
  });
  return (text) => {
    if (all[text]) return all[text];
    for (const { shape, theirs } of open) {
      const found = shape.exec(text);
      if (found) return theirs.replace(/\{(\d)\}/g, (_, i) => found[Number(i) + 1] ?? "");
    }
    return text;
  };
}

/** Takes the language out of an address: `/fr/prices` is the page `/prices` in French. */
export function splitPath(address: string, languages: readonly string[] = []) {
  const language = languages.find((one) => address === `/${one}` || address.startsWith(`/${one}/`));
  return { language, path: language ? address.slice(language.length + 1) || "/" : address };
}
