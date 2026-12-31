/** What a server and a page both do with words. Nothing in here may bring a server along. */

/** Every country and territory. The language tables know them; what they know beside them is no place to live in. */
export const countries = (): { value: string; label: string }[] => {
  const letters = Array.from({ length: 26 }, (_, n) => String.fromCodePoint(65 + n));
  const names = new Intl.DisplayNames("en", { type: "region", fallback: "none" });
  return letters
    .flatMap((one) => letters.map((two) => one + two))
    .filter((code) => new Intl.Locale(`und-${code}`).region === code)
    .filter((code) => !/^(?:AC|AN|CP|CQ|DG|E[AUZ]|IC|QO|TA|UN|X[AB]|ZZ)$/.test(code))
    .map((value) => ({ value, label: names.of(value) ?? "" }))
    .filter(({ label }) => label)
    .toSorted((one, two) => one.label.localeCompare(two.label));
};

const NAMED = /\{(\w+)\}/g;
/** "Hello {name}" with a name in it. What nobody gave stays as it is, so that it is seen. */
export const fill = (text: string, words: Words = {}): string =>
  text.replace(NAMED, (whole, name: string) => String(words[name] ?? whole));
export type Words = Readonly<Record<string, string | number>>;
export const namesIn = (text: string): string[] =>
  [...text.matchAll(NAMED)].map(([, name]) => name!);
