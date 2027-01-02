import { localDate, weekday, zonedTime } from "./dates.ts";
import { formatDate, formatList, say } from "./format.ts";
import { checkRepeat, type Repeat } from "./repeats.ts";

const DAYS = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"];
const FREQUENCY = { day: "DAILY", week: "WEEKLY", month: "MONTHLY", year: "YEARLY" } as const;
const EVERYS = ["day", "week", "month", "year"] as const;

/**
 * The repeat as calendar apps write it in their files (RRULE). `zone`: where it happens, when it has a time of day.
 * @example formatRRule({ every: "month", weekdays: [2], nth: 2, count: 6 }) // "FREQ=MONTHLY;BYDAY=2TU;COUNT=6"
 */
export function formatRRule(repeat: Repeat, zone?: string): string {
  checkRepeat(repeat);
  const { every, interval = 1, weekdays, nth, monthDay, until, count } = repeat;
  const end =
    until && (zone ? zonedTime(until, "23:59", zone).replace(/\.\d+/, "") : localDate(until));
  return [
    `FREQ=${FREQUENCY[every]}`,
    interval > 1 && `INTERVAL=${interval}`,
    weekdays && `BYDAY=${weekdays.map((day) => `${nth ?? ""}${DAYS[day - 1]}`).join(",")}`,
    monthDay !== undefined && `BYMONTHDAY=${monthDay}`,
    count !== undefined && `COUNT=${count}`,
    end && `UNTIL=${end.replace(/[-:]/g, "")}`,
  ]
    .filter(Boolean)
    .join(";");
}

const same = (one: string | undefined) => (day: RegExpExecArray | null) =>
  day !== null && day[1] === one;
/** `2TU,2FR` as its days and the second of them. Nothing when each has a number of its own. */
function daysFrom(value: string): Partial<Repeat> | undefined {
  const days = value.split(",").map((day) => /^([+-]?\d)?(MO|TU|WE|TH|FR|SA|SU)$/.exec(day));
  const nth = days[0]?.[1];
  if (!days.every(same(nth))) return undefined;
  const weekdays = days.map((day) => DAYS.indexOf(day![2]!) + 1);
  return nth ? { weekdays, nth: Number(nth) } : { weekdays };
}
/** `20270630T215900Z` as the date it is there. */
function dateFrom(value: string, zone: string): string {
  const end = value
    .replace(/^(\d{4})(\d\d)(\d\d)/, "$1-$2-$3")
    .replace(/T(\d\d)(\d\d)(\d\d)/, "T$1:$2:$3");
  return end.endsWith("Z") ? localDate(end, zone) : end.slice(0, 10);
}
const everyOf = (value: string): Partial<Repeat> | undefined => {
  const every = EVERYS.find((one) => FREQUENCY[one] === value);
  return every && { every };
};
/** What each part of the text says. Nothing when it can't be kept. */
const PARTS: Readonly<
  Record<string, (value: string, zone: string, text: string) => Partial<Repeat> | undefined>
> = {
  FREQ: everyOf,
  INTERVAL: (value) => ({ interval: Number(value) }),
  COUNT: (value) => ({ count: Number(value) }),
  BYMONTHDAY: (value) => (value.includes(",") ? undefined : { monthDay: Number(value) }),
  BYDAY: daysFrom,
  UNTIL: (value, zone) => ({ until: dateFrom(value, zone) }),
  // On which day a week begins counts only for every second week.
  WKST: (value, _, text) => (value === "MO" || !/INTERVAL/i.test(text) ? {} : undefined),
};

/**
 * Reads an RRULE from the file of a calendar app. What it can't keep exactly is an error, so nothing is read wrong.
 * @example parseRRule("FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,FR") // { every: "week", interval: 2, weekdays: [1, 5] }
 */
export function parseRRule(text: string, zone = "UTC"): Repeat {
  const repeat: Partial<Repeat> = {};
  const parts = text
    .trim()
    .replace(/^RRULE:/i, "")
    .split(";")
    .filter(Boolean);
  for (const part of parts) {
    const [name = "", value = ""] = part.toUpperCase().split("=");
    const said = Object.hasOwn(PARTS, name) ? PARTS[name]!(value, zone, text) : undefined;
    if (!said) throw unread(text, part);
    Object.assign(repeat, said);
  }
  if (!isWhole(repeat)) throw unread(text, "its FREQ");
  checkRepeat(repeat);
  return repeat;
}
const isWhole = (repeat: Partial<Repeat>): repeat is Repeat => repeat.every !== undefined;
const unread = (text: string, part: string): RangeError =>
  new RangeError(
    `"${text}" can't be read because of ${part}. The package rrule-temporal knows all of them.`,
  );

type Sentence = readonly [one: string, several: string];
const NTH: Readonly<Record<number, Sentence>> = {
  1: ["every month on the first {1}", "every {0} months on the first {1}"],
  2: ["every month on the second {1}", "every {0} months on the second {1}"],
  3: ["every month on the third {1}", "every {0} months on the third {1}"],
  4: ["every month on the fourth {1}", "every {0} months on the fourth {1}"],
  5: ["every month on the fifth {1}", "every {0} months on the fifth {1}"],
  [-1]: ["every month on the last {1}", "every {0} months on the last {1}"],
};
const EVERY: Readonly<Record<Repeat["every"], Sentence>> = {
  day: ["every day", "every {0} days"],
  week: ["every week on {1}", "every {0} weeks on {1}"],
  month: ["every month on day {1}", "every {0} months on day {1}"],
  year: ["every year on {1}", "every {0} years on {1}"],
};
function sentenceOf({ every, interval = 1, weekdays, nth, monthDay }: Repeat): Sentence {
  if (every === "month" && monthDay === -1)
    return ["every month on the last day", "every {0} months on the last day"];
  if (!weekdays || every === "week") return EVERY[every];
  if (every === "month")
    return NTH[nth ?? 0] ?? ["every month on each {1}", "every {0} months on each {1}"];
  return interval === 1 ? EVERY.week : ["", "every {0} days, but only on {1}"];
}

/**
 * The repeat in words. In another language with the project's words for these sentences, as `pluralize`.
 * @example formatRepeat("2027-01-04", { every: "week", interval: 2, weekdays: [1, 5] }) // "every 2 weeks on Monday and Friday"
 * @example formatRepeat("2027-01-12", { every: "month", weekdays: [2], nth: 2, until: "2027-06-30" }) // "every month on the second Tuesday, until June 30, 2027"
 */
export function formatRepeat(first: string, repeat: Repeat): string {
  checkRepeat(repeat);
  const { every, interval = 1, weekdays = [weekday(first)], monthDay, until, count } = repeat;
  const isEachDay = interval === 1 && every !== "month" && new Set(weekdays).size === 7;
  const [one, several] = isEachDay ? EVERY.day : sentenceOf(repeat);
  const said = say(interval, one, several, (reader) => {
    if (every === "year") return [formatDate(first, { month: "long", day: "numeric" }, reader)];
    if (every === "month" && !repeat.weekdays)
      return [String(monthDay ?? Number(localDate(first).slice(8)))];
    // The first of January 2024 was a Monday.
    const names = weekdays
      .toSorted((a, b) => a - b)
      .map((day) => formatDate(`2024-01-0${day}`, { weekday: "long" }, reader));
    return [formatList(names, "and", reader)];
  });
  if (count !== undefined) return say(count, "{1}, {0} time", "{1}, {0} times", () => [said]);
  if (until === undefined) return said;
  return say(2, "{1}, until {2}", "{1}, until {2}", (reader) => [
    said,
    formatDate(localDate(until), "long", reader),
  ]);
}
