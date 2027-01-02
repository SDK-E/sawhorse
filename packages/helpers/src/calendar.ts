import { addDays, endOfMonth, localDate, startOfMonth, startOfWeek, weekday } from "./dates.ts";

/** Which days count as working days. */
export interface WorkingDays {
  /** Days of the week, Monday is 1. Left out: Monday to Friday. */
  weekdays?: readonly number[] | undefined;
  /** Dates on which nobody works: `"2026-12-25"`, or records with a `date`. */
  holidays?: readonly (string | { readonly date: string })[] | undefined;
}
const WEEK = [1, 2, 3, 4, 5];

/**
 * Whether people work on a date.
 * @example isWorkingDay("2026-12-25", { holidays: ["2026-12-25"] }) // false
 */
export const isWorkingDay = (
  when: string,
  { weekdays = WEEK, holidays = [] }: WorkingDays = {},
): boolean => {
  const date = localDate(when);
  const isIt = (one: string | { readonly date: string }) =>
    (typeof one === "string" ? one : one.date) === date;
  return weekdays.includes(weekday(date)) && !holidays.some(isIt);
};

/**
 * So many working days later, or earlier. With 0 the date itself, or the next one on which people work.
 * @example addWorkingDays("2026-12-24", 2, { holidays: ["2026-12-25"] }) // "2026-12-29"
 * @example addWorkingDays("2026-12-26", 0) // "2026-12-28"
 */
export function addWorkingDays(when: string, many: number, how: WorkingDays = {}): string {
  if (!Number.isInteger(many)) throw new RangeError(`${many} is no whole number of days.`);
  if (!(how.weekdays ?? WEEK).some((day) => day >= 1 && day <= 7))
    throw new RangeError("weekdays names no day of the week. Monday is 1, Sunday is 7.");
  const step = many < 0 ? -1 : 1;
  let date = localDate(when);
  let left = Math.abs(many);
  if (left === 0) while (!isWorkingDay(date, how)) date = addDays(date, 1);
  while (left > 0) {
    date = addDays(date, step);
    if (isWorkingDay(date, how)) left--;
  }
  return date;
}

/**
 * How many working days there are after one date, up to and with another.
 * @example workingDaysBetween("2026-12-24", "2026-12-29", { holidays: ["2026-12-25"] }) // 2
 */
export function workingDaysBetween(from: string, to: string, how: WorkingDays = {}): number {
  const last = localDate(to);
  let many = 0;
  for (let date = addDays(localDate(from), 1); date <= last; date = addDays(date, 1))
    if (isWorkingDay(date, how)) many++;
  return many;
}

/**
 * The number of its week, as calendars in Europe count: week 1 has the first Thursday of the year.
 * @example weekNumber("2027-01-01") // 53
 */
export function weekNumber(when: string): number {
  const thursday = addDays(startOfWeek(when), 3);
  return (
    Math.floor((Date.parse(thursday) - Date.parse(`${thursday.slice(0, 4)}-01-01`)) / 6048e5) + 1
  );
}

/**
 * The weeks of a month for a calendar, each with seven dates. The first and the last reach into the months beside it.
 * `begins`: the day on which a week begins, 7 for Sunday.
 * @example monthGrid("2027-02-10").map((week) => week[0]) // ["2027-02-01", "2027-02-08", "2027-02-15", "2027-02-22"]
 * @example monthGrid("2027-02-10", 7)[0]?.[0] // "2027-01-31"
 */
export function monthGrid(when: string, begins = 1): string[][] {
  const [first, last] = [startOfMonth(when), endOfMonth(when)];
  const weeks: string[][] = [];
  let date = addDays(first, -((weekday(first) - begins + 7) % 7));
  for (; date <= last; date = addDays(date, 7))
    weeks.push(Array.from({ length: 7 }, (_, many) => addDays(date, many)));
  return weeks;
}
