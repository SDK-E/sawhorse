import { Select } from "@sdk-e/sawhorse-screens";
import { VisitContext } from "@sdk-e/sawhorse-screens/live";
import { useContext } from "react";
import { splitPath, wordsIn, type Words } from "./words.ts";

/** The words of the project in the language of the page: `const say = useWords(words)`, then `say.hello`. */
export const useWords = <W extends Words>(words: W): W =>
  wordsIn(words, useContext(VisitContext).language);

const nameOf = (language: string): string =>
  new Intl.DisplayNames(language, { type: "language" }).of(language) ?? language;

/** Lets a visitor choose one of the languages of the project. It is kept for the next time. Nothing where there is one. */
export function LanguagePicker({ label }: { label?: string }) {
  const { languages = [], language, say } = useContext(VisitContext);
  if (languages.length < 2) return null;
  const choose = (to: string): void => {
    document.cookie = `language=${to}; path=/; max-age=31536000; samesite=lax`;
    const { language: said, path } = splitPath(location.pathname, languages);
    if (said) location.assign(`/${to}${path}${location.search}`);
    else location.reload();
  };
  return (
    <Select
      label={label ?? say("Language")}
      options={languages.map((one) => ({ value: one, label: nameOf(one) }))}
      value={language}
      onChange={choose}
    />
  );
}
