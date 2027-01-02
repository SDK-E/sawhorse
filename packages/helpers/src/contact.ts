import { electronicFormatIBAN, friendlyFormatIBAN, isValidBIC, isValidIBAN } from "ibantools";
import { isSupportedCountry, parsePhoneNumberFromString } from "libphonenumber-js";
import { euVat } from "stdnum";
import { validate as isBritish } from "stdnum/gb/vat";
import { validate as isNorwegian } from "stdnum/no/mva";

// The same form that a field of a mail address asks for.
const MAIL = /^(?!\.)(?!.*\.\.)[\w'+.-]*[\w+-]@(?:[a-z\d](?:[a-z\d-]*[a-z\d])?\.)+[a-z]{2,}$/i;

/**
 * A mail address as one keeps it: in small letters, nothing around it. Nothing when it is none.
 * @example normalizeEmail(" Ana@Example.com ") // "ana@example.com"
 */
export function normalizeEmail(text: string): string | undefined {
  const plain = text.trim().toLowerCase();
  return MAIL.test(plain) ? plain : undefined;
}

/**
 * Whether it is written like a mail address. Only a mail to it says whether somebody reads there.
 * @example isEmail("ana@example") // false
 */
export const isEmail = (text: string): boolean => MAIL.test(text);

/**
 * A web address as somebody typed it, complete. Nothing when it leads to no site.
 * @example normalizeUrl("Example.com/prices") // "https://example.com/prices"
 * @example normalizeUrl("ana@example.com") // undefined
 */
export function normalizeUrl(text: string): string | undefined {
  const plain = text.trim();
  const url = URL.parse(/^[a-z][a-z\d+.-]*:(?!\d)/i.test(plain) ? plain : `https://${plain}`);
  if (!url || !/^https?:$/.test(url.protocol) || url.username || /\s/.test(plain)) return undefined;
  if (!/^(?:localhost|\[.+\]|.+\.[^.]+\.?)$/.test(url.hostname)) return undefined;
  return url.pathname === "/" && !url.search && !url.hash ? url.origin : url.href;
}

/**
 * Whether it is a complete web address, with `https://` or `http://`.
 * @example isUrl("https://example.com") // true
 * @example isUrl("example.com") // false
 */
export const isUrl = (text: string): boolean =>
  /^https?:\/\//i.test(text) && normalizeUrl(text) !== undefined;

function phoneOf(text: string, country?: string) {
  if (country !== undefined && !isSupportedCountry(country))
    throw new Error(`"${country}" is no country. Write its two letters: isPhone(text, "FR")`);
  const phone = parsePhoneNumberFromString(text, country);
  return phone?.isValid() ? phone : undefined;
}

/**
 * A phone number as one keeps it and calls it from everywhere. `country`: where a number without + is from. Nothing when it is none.
 * @example normalizePhone("06 12 34 56 78", "FR") // "+33612345678"
 */
export const normalizePhone = (text: string, country?: string): string | undefined =>
  phoneOf(text, country)?.number;

/**
 * Whether there can be such a phone number.
 * @example isPhone("+33 6 12 34 56 78") // true
 * @example isPhone("06 12 34", "FR") // false
 */
export const isPhone = (text: string, country?: string): boolean =>
  phoneOf(text, country) !== undefined;

/**
 * A phone number for people to read. `country`: where they are, so its own numbers stand as one dials them there.
 * @example formatPhone("+33612345678") // "+33 6 12 34 56 78"
 * @example formatPhone("+33612345678", "FR") // "06 12 34 56 78"
 */
export function formatPhone(text: string, country?: string): string {
  const phone = phoneOf(text, country);
  if (!phone) return text;
  return phone.country === country ? phone.formatNational() : phone.formatInternational();
}

/**
 * The number of a bank account as one keeps it. Nothing when it is none: its own check digits say so.
 * @example normalizeIban("fr76 3000 6000 0112 3456 7890 189") // "FR7630006000011234567890189"
 * @example normalizeIban("FR76 3000 6000 0112 3456 7890 188") // undefined
 */
export function normalizeIban(text: string): string | undefined {
  const plain = electronicFormatIBAN(text) ?? "";
  return isValidIBAN(plain) ? plain : undefined;
}

/**
 * Whether it is the number of a bank account.
 * @example isIban("DE89 3704 0044 0532 0130 00") // true
 */
export const isIban = (text: string): boolean => normalizeIban(text) !== undefined;

/**
 * The number of a bank account for people to read, in groups of four.
 * @example formatIban("DE89370400440532013000") // "DE89 3704 0044 0532 0130 00"
 */
export const formatIban = (text: string): string => friendlyFormatIBAN(text) ?? text;

/**
 * Whether it is the code of a bank.
 * @example isBic("DEUTDEFF") // true
 */
export const isBic = (text: string): boolean => isValidBIC(text.trim().toUpperCase());

/** Two countries that aren't in the union have such numbers too. */
const OTHERS: Readonly<Record<string, (text: string) => { isValid: boolean }>> = {
  GB: isBritish,
  NO: isNorwegian,
};

/**
 * Whether it is a VAT number of a country in Europe: its form and its check digits. Whether a company has it, only the tax office says.
 * @example isVatNumber("FR 40 303 265 045") // true
 * @example isVatNumber("FR 40 303 265 046") // false
 */
export function isVatNumber(text: string): boolean {
  const plain = text.toUpperCase().replace(/[^A-Z\d]/g, "");
  const country = plain.slice(0, 2).replace("EL", "GR");
  const known = OTHERS[country] ? [{ validate: OTHERS[country] }] : euVat[country];
  return known?.some(({ validate }) => validate(plain).isValid) ?? false;
}
