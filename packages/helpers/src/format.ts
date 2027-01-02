import { begun, daysBetween, isDate, read } from "./dates.ts";
import { languageOf, once, readerNow, zoneOf, type Reader } from "./here.ts";

/** How long it is, or what of it is shown: `{ month: "long", year: "numeric" }`. */
export type Look = "short" | "medium" | "long" | "full" | Intl.DateTimeFormatOptions;

/** Whoever reads, when it isn't the one who is here: for a mail, or a paper. */
export type For = Pick<Reader, "language" | "zone">;

const looks = (look: Look, name: "dateStyle" | "timeStyle"): Intl.DateTimeFormatOptions =>
  typeof look === "string" ? { [name]: look } : look;
const maker = (when: string, how: Intl.DateTimeFormatOptions, reader?: For): Intl.DateTimeFormat =>
  once(Intl.DateTimeFormat, languageOf(reader), {
    ...how,
    timeZone: isDate(when) ? "UTC" : zoneOf(reader),
  });

/**
 * A date as people read it. Of a time, its date where the reader is.
 * @example formatDate("2026-12-31") // "Dec 31, 2026"
 * @example formatDate("2026-12-31", { weekday: "long" }) // "Thursday"
 * @example formatDate("2026-12-31", "long", { language: "fr" }) // "31 décembre 2026"
 */
export const formatDate = (when: string, look: Look = "medium", reader?: For): string =>
  maker(when, looks(look, "dateStyle"), reader).format(read(when));

/**
 * What the clock shows, as people read it.
 * @example formatTime("2026-12-31T09:30:00Z", { language: "de", zone: "Europe/Berlin" }) // "10:30"
 */
export const formatTime = (time: string, reader?: For): string =>
  maker(time, { timeStyle: "short" }, reader).format(read(time));

/**
 * The date and the clock.
 * @example formatDateTime("2026-12-31T09:30:00Z", "medium", { language: "de", zone: "Europe/Berlin" }) // "31.12.2026, 10:30"
 */
export const formatDateTime = (
  time: string,
  look: "short" | "medium" | "long" | "full" = "medium",
  reader?: For,
): string => maker(time, { dateStyle: look, timeStyle: "short" }, reader).format(read(time));

/**
 * From one date or time to another, without saying anything twice.
 * @example formatDateRange("2026-12-28", "2026-12-31", "long") // "December 28 – 31, 2026"
 */
export const formatDateRange = (
  from: string,
  to: string,
  look: Look = "medium",
  reader?: For,
): string => {
  const said = maker(from, looks(look, "dateStyle"), reader).formatRange(read(from), read(to));
  // Node puts thin spaces here and Chrome usual ones: a page drawn on the server would be another one in the browser.
  return said.replaceAll("\u2009", " ");
};

const STEPS = [
  ["year", 31_536_000],
  ["month", 2_628_000],
  ["week", 604_800],
  ["day", 86_400],
  ["hour", 3600],
  ["minute", 60],
] as const;

/**
 * How long ago it was, or how soon it will be. Of a date in days: "yesterday", "in 3 days".
 * @example timeAgo("2026-12-31T09:00:00Z", { from: "2026-12-31T12:00:00Z" }) // "3 hours ago"
 * @example timeAgo("2027-01-01", { from: "2026-12-31" }) // "tomorrow"
 */
export function timeAgo(when: string, reader: For & { from?: string } = {}): string {
  const format = once(Intl.RelativeTimeFormat, languageOf(reader), { numeric: "auto" });
  const from = reader.from ?? begun();
  const seconds = isDate(when)
    ? daysBetween(from, when) * 86_400
    : (read(when) - read(from)) / 1000;
  const far = Math.abs(seconds);
  const step = STEPS.find(([, size]) => far >= size * 0.995);
  if (step) return format.format(Math.round(seconds / step[1]), step[0]);
  return isDate(when) ? format.format(0, "day") : format.format(0, "second");
}

/**
 * So many minutes as hours and minutes.
 * @example formatDuration(90) // "1 hr, 30 min"
 */
export function formatDuration(minutes: number, reader?: For): string {
  const unit = (many: number, name: "day" | "hour" | "minute") =>
    formatNumber(many, { style: "unit", unit: name, unitDisplay: "short" }, reader);
  const whole = Math.round(minutes);
  const parts = [
    { many: Math.trunc(whole / 1440), name: "day" },
    { many: Math.trunc((whole % 1440) / 60), name: "hour" },
    { many: whole % 60, name: "minute" },
  ] as const;
  const said = parts.filter(({ many }) => many !== 0).map(({ many, name }) => unit(many, name));
  return said.length > 0
    ? once(Intl.ListFormat, languageOf(reader), { type: "unit", style: "short" }).format(said)
    : unit(0, "minute");
}

/**
 * A number with the signs of the reader's language.
 * @example formatNumber(1234.5) // "1,234.5"
 * @example formatNumber(1234.5, {}, { language: "de" }) // "1.234,5"
 */
export const formatNumber = (
  number: number,
  how: Intl.NumberFormatOptions = {},
  reader?: For,
): string => once(Intl.NumberFormat, languageOf(reader), how).format(number);

/**
 * An amount of money. A whole one stands without its cents, unless you ask for them.
 * @example formatMoney(1200, "EUR") // "€1,200"
 * @example formatMoney(1200, "EUR", { trailingZeroDisplay: "auto" }) // "€1,200.00"
 * @example formatMoney(12.5, "EUR", {}, { language: "de" }) // "12,50 €"
 */
export const formatMoney = (
  amount: number,
  currency: string,
  how: Intl.NumberFormatOptions = {},
  reader?: For,
): string =>
  formatNumber(
    amount,
    {
      style: "currency",
      currency,
      currencyDisplay: "narrowSymbol",
      trailingZeroDisplay: "stripIfInteger",
      ...how,
    },
    reader,
  );

/**
 * A share of one as percent.
 * @example formatPercent(0.256) // "25.6%"
 */
export const formatPercent = (share: number, places = 1, reader?: For): string =>
  formatNumber(share, { style: "percent", maximumFractionDigits: places }, reader);

const SIZES = ["byte", "kilobyte", "megabyte", "gigabyte", "terabyte"];

/**
 * The size of a file.
 * @example formatBytes(1_500_000) // "1.5 MB"
 */
export function formatBytes(bytes: number, reader?: For): string {
  const at = Math.min(Math.trunc(Math.log10(Math.max(bytes, 1)) / 3), SIZES.length - 1);
  const how = { style: "unit", unit: SIZES[at]!, maximumFractionDigits: 1 } as const;
  return formatNumber(bytes / 1000 ** at, how, reader);
}

/**
 * Several as one would say them. With `"or"` as a choice.
 * @example formatList(["Lyon", "Vienna", "Annecy"]) // "Lyon, Vienna, and Annecy"
 * @example formatList(["tea", "milk"], "or") // "tea or milk"
 */
export const formatList = (
  all: readonly string[],
  word: "and" | "or" = "and",
  reader?: For,
): string =>
  once(Intl.ListFormat, languageOf(reader), {
    type: word === "and" ? "conjunction" : "disjunction",
  }).format(all);

/** The sentence for so many, in the project's words. `more`: what stands at {1} and {2}, in the language that the sentence has. */
export function say(
  many: number,
  one: string,
  other: string,
  more: (reader: For) => readonly string[] = () => [],
): string {
  const { words, written = "en" } = readerNow();
  const theirs = words?.(other);
  const language = theirs === undefined ? written : languageOf();
  const forms: Readonly<Record<string, string>> =
    typeof theirs === "string" ? { other: theirs } : (theirs ?? { one, other });
  const form = forms[once(Intl.PluralRules, language, {}).select(many)] ?? forms["other"] ?? other;
  const values = [formatNumber(many), ...more({ language })];
  return form.replace(/\{(\d)\}/g, (place, at: string) => values[Number(at)] ?? place);
}

/**
 * The right form for so many, in every language. The project's words say the others under the second form:
 * `{ "{0} seats": { "one": "{0} place", "other": "{0} places" } }`, with as many forms as the language has.
 * @example pluralize(1, "{0} seat", "{0} seats") // "1 seat"
 * @example pluralize(1200, "{0} seat", "{0} seats") // "1,200 seats"
 */
export const pluralize = (many: number, one: string, other: string): string =>
  say(many, one, other);
