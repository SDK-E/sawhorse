import { once, readerNow, zoneOf } from "./here.ts";

const MINUTE = 60_000;
const DAY = 1440 * MINUTE;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
export const isDate = (when: string): boolean => DATE.test(when);

/** A date as the moment it begins in UTC, where every day has 24 hours. */
export function read(when: string): number {
  const at = Date.parse(when);
  const isRight =
    !Number.isNaN(at) && (!isDate(when) || new Date(at).toISOString().startsWith(when));
  if (isRight && /^\d{4}-/.test(when)) return at;
  throw new RangeError(
    `"${when}" is no date and no time. A date is "2026-12-31", a time is "2026-12-31T09:30:00Z". From a Date: date.toISOString().`,
  );
}
const write = (at: number, isDay: boolean): string =>
  isDay ? new Date(at).toISOString().slice(0, 10) : new Date(at).toISOString();

/**
 * This moment, as a field of time holds it.
 * @example now() > "2026-01-01T00:00:00Z" // true
 */
export const now = (): string => new Date().toISOString();

/** While a page is drawn, the moment it was asked for: server and browser then write the same. */
export const begun = (): string => readerNow().drawn ?? now();

/**
 * The date it is where the reader is, or in a zone.
 * @example today("Europe/Paris").length // 10
 */
export const today = (zone?: string): string => localDate(begun(), zone);

const partsIn = (time: string, zone?: string): string => {
  const how = {
    timeZone: zone ?? zoneOf(),
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  };
  const all = once(Intl.DateTimeFormat, "en-US", how).formatToParts(read(time));
  const of = (name: string) => all.find(({ type }) => type === name)!.value;
  return `${of("year").padStart(4, "0")}-${of("month")}-${of("day")}T${of("hour")}:${of("minute")}:${of("second")}`;
};

/**
 * The date on which a time falls, where the reader is or in a zone. A date stays what it is.
 * @example localDate("2026-12-31T23:30:00Z", "Europe/Paris") // "2027-01-01"
 */
export const localDate = (when: string, zone?: string): string =>
  isDate(when) ? write(read(when), true) : partsIn(when, zone).slice(0, 10);

/**
 * What the clock shows at a time.
 * @example localTime("2026-07-01T07:30:00Z", "Europe/Paris") // "09:30"
 */
export const localTime = (time: string, zone?: string): string => partsIn(time, zone).slice(11, 16);

/**
 * The time at which the clock shows this on a date. Right also on days when the clocks change.
 * @example zonedTime("2026-07-01", "09:30", "Europe/Paris") // "2026-07-01T07:30:00.000Z"
 */
export function zonedTime(date: string, clock: string, zone?: string): string {
  if (!/^\d{1,2}:\d{2}$/.test(clock))
    throw new RangeError(`"${clock}" is no time of day. Write "09:30".`);
  const aim = read(`${localDate(date)}T${clock.padStart(5, "0")}:00Z`);
  let at = aim;
  // Twice: the first guess may stand on the other side of a change of the clocks.
  for (let i = 0; i < 2; i++)
    at += aim - Date.parse(`${partsIn(new Date(at).toISOString(), zone)}Z`);
  return new Date(at).toISOString();
}

function add(when: string, many: number, each: number): string {
  const isDay = isDate(when);
  if (isDay && (many * each) % DAY !== 0)
    throw new RangeError(
      `"${when}" is a date, so it moves by whole days. zonedTime("${when}", "09:00") makes a time of it.`,
    );
  return write(read(when) + many * each, isDay);
}

/**
 * Some minutes later, or earlier with a minus.
 * @example addMinutes("2026-12-31T23:50:00Z", 15) // "2027-01-01T00:05:00.000Z"
 */
export const addMinutes = (time: string, many: number): string => add(time, many, MINUTE);

/**
 * Some hours later, or earlier.
 * @example addHours("2026-12-31T23:00:00Z", -2) // "2026-12-31T21:00:00.000Z"
 */
export const addHours = (time: string, many: number): string => add(time, many, 60 * MINUTE);

/**
 * Some days later, or earlier. A date gives a date. A time gives a time, and each day is 24 hours: after the clocks
 * change, it shows another hour. For the same hour take `zonedTime(addDays(localDate(time), 1), localTime(time))`.
 * @example addDays("2026-12-31", 1) // "2027-01-01"
 */
export const addDays = (when: string, many: number): string => add(when, many, DAY);

/**
 * Some months later, or earlier. The 31st becomes the last day of a shorter month.
 * @example addMonths("2027-01-31", 1) // "2027-02-28"
 */
export function addMonths(when: string, many: number): string {
  const at = new Date(read(when));
  const day = at.getUTCDate();
  at.setUTCDate(1);
  at.setUTCMonth(at.getUTCMonth() + many);
  const last = new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth() + 1, 0)).getUTCDate();
  at.setUTCDate(Math.min(day, last));
  return write(at.getTime(), isDate(when));
}

/**
 * Some years later, or earlier.
 * @example addYears("2028-02-29", 1) // "2029-02-28"
 */
export const addYears = (when: string, many: number): string => addMonths(when, many * 12);

/**
 * How many days from one date to another. A time counts as its date where the reader is.
 * @example daysBetween("2026-12-30", "2027-01-02") // 3
 */
export const daysBetween = (from: string, to: string): number =>
  (read(localDate(to)) - read(localDate(from))) / DAY;

/**
 * How many minutes from one time to another.
 * @example minutesBetween("2026-12-31T09:00:00Z", "2026-12-31T10:30:00Z") // 90
 */
export const minutesBetween = (from: string, to: string): number =>
  (read(to) - read(from)) / MINUTE;

/**
 * How many years old somebody is, or was on a date.
 * @example age("1990-06-15", "2026-06-14") // 35
 */
export function age(birth: string, on: string = today()): number {
  const [from, to] = [localDate(birth), localDate(on)];
  const years = Number(to.slice(0, 4)) - Number(from.slice(0, 4));
  return addYears(from, years) > to ? years - 1 : years;
}

/**
 * The Monday of its week.
 * @example startOfWeek("2026-12-31") // "2026-12-28"
 */
export const startOfWeek = (when: string): string => addDays(localDate(when), 1 - weekday(when));

/**
 * The Sunday of its week.
 * @example endOfWeek("2026-12-31") // "2027-01-03"
 */
export const endOfWeek = (when: string): string => addDays(startOfWeek(when), 6);

/**
 * The first date of its month.
 * @example startOfMonth("2026-12-31") // "2026-12-01"
 */
export const startOfMonth = (when: string): string => `${localDate(when).slice(0, 7)}-01`;

/**
 * The last date of its month.
 * @example endOfMonth("2028-02-10") // "2028-02-29"
 */
export const endOfMonth = (when: string): string => addDays(addMonths(startOfMonth(when), 1), -1);

/**
 * The first date of its quarter.
 * @example startOfQuarter("2026-12-31") // "2026-10-01"
 */
export const startOfQuarter = (when: string): string =>
  addMonths(startOfMonth(when), -((Number(localDate(when).slice(5, 7)) - 1) % 3));

/**
 * The first date of its year.
 * @example startOfYear("2026-12-31") // "2026-01-01"
 */
export const startOfYear = (when: string): string => `${localDate(when).slice(0, 4)}-01-01`;

/**
 * The last date of its year.
 * @example endOfYear("2026-02-10") // "2026-12-31"
 */
export const endOfYear = (when: string): string => `${localDate(when).slice(0, 4)}-12-31`;

/**
 * The day of the week, from 1 for Monday to 7 for Sunday.
 * @example weekday("2026-12-31") // 4
 */
export const weekday = (when: string): number => new Date(read(localDate(when))).getUTCDay() || 7;

/**
 * All dates from one to another, both included.
 * @example dateRange("2026-12-30", "2027-01-01") // ["2026-12-30", "2026-12-31", "2027-01-01"]
 */
export const dateRange = (from: string, to: string): string[] =>
  Array.from({ length: Math.max(0, daysBetween(from, to) + 1) }, (_, many) =>
    addDays(localDate(from), many),
  );
