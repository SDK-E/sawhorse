import makeSlug from "@sindresorhus/slugify";
import { escape } from "es-toolkit";
import { languageOf } from "./here.ts";

/**
 * The first letter in capitals, as its language writes it.
 * @example capitalize("élan") // "Élan"
 * @example capitalize("istanbul", "tr") // "İstanbul"
 */
export function capitalize(text: string, language: string = languageOf()): string {
  const [first = ""] = text;
  return first.toLocaleUpperCase(language) + text.slice(first.length);
}

/**
 * A text for an address of a page. Letters of other scripts are written in ours.
 * @example slugify("Crème brûlée & tea") // "creme-brulee-and-tea"
 * @example slugify("Größe", "de") // "groesse"
 */
export const slugify = (text: string, language: string = languageOf()): string =>
  makeSlug(text, { locale: language, decamelize: false });

/**
 * So many letters at most, cut between two words.
 * @example truncate("A long walk by the sea", 12) // "A long walk…"
 */
export function truncate(text: string, most: number): string {
  const plain = text.trim();
  if (plain.length <= most) return plain;
  const cut = plain.slice(0, most);
  const end = /\s/.test(plain[most - 1]!) ? most : cut.search(/\s+\S*$/);
  // One very long word is cut inside, but never in the middle of a letter.
  const kept =
    end > most / 2 ? cut.slice(0, end) : cut.slice(0, -1).replace(/[\uD800-\uDBFF]$/, "");
  return `${kept.trimEnd().replace(/[,;:.–-]$/, "")}…`;
}

/**
 * One blank between words, and none around them.
 * @example collapseWhitespace("  a\n  b ") // "a b"
 */
export const collapseWhitespace = (text: string): string => text.replace(/\s+/g, " ").trim();

/**
 * Letters without their accents, to compare what people typed.
 * @example removeAccents("Crème brûlée") // "Creme brulee"
 */
export const removeAccents = (text: string): string =>
  text.normalize("NFD").replace(/\p{M}/gu, "").normalize("NFC");

/**
 * The first letters of a name, two at most.
 * @example initials("Ada King Lovelace") // "AL"
 */
export function initials(name: string): string {
  const all = name.split(/[\s.-]+/).filter((one) => /^[\p{L}\p{N}]/u.test(one));
  const ends = all.length > 1 ? [all[0]!, all.at(-1)!] : all;
  return ends.map((one) => capitalize([...one][0]!)).join("");
}

/**
 * A text that is safe inside HTML you write yourself.
 * @example escapeHtml("<b>Tom & Co</b>") // "&lt;b&gt;Tom &amp; Co&lt;/b&gt;"
 */
export const escapeHtml = (text: string): string => escape(text);
