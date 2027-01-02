import { calendarOf } from "./places.ts";

/** One day on which a country doesn't work. */
export interface Holiday {
  /** `"2027-12-25"` */
  date: string;
  /** `"Christmas Day"` */
  name: string;
  /** Only from this hour on, `"12:00"`. Left out: the whole day. */
  from?: string;
}
/** What else one wants to know. */
export interface HolidaysAsked {
  /** `"fr"`. Left out: that of the country. Where a name isn't known in it, in English. */
  language?: string | undefined;
  /** Also the days on which people stop at noon, as on 24 December in Iceland. */
  halfDays?: boolean | undefined;
}

const DAY = 86_400_000;
const plus = (date: string, many: number): string =>
  new Date(Date.parse(date) + many * DAY).toISOString().slice(0, 10);

/** All of one year. Those of several days, such as the end of Ramadan, are one each. */
function ofYear(place: string, year: number, language: string | undefined): Holiday[] {
  const calendar = calendarOf(place, language ? [language, "en"] : []);
  const open = calendar.getHolidays(year).filter(({ type }) => type === "public");
  return open.flatMap(({ date, name, start, end }) => {
    const [day = "", clock = "00:00"] = date.split(" ");
    const from = clock.slice(0, 5);
    if (from !== "00:00") return [{ date: day, name, from }];
    const many = Math.max(1, Math.round((end.getTime() - start.getTime()) / DAY));
    return Array.from({ length: many }, (_, at) => ({ date: plus(day, at), name }));
  });
}
const yearOf = (date: string): number => Number(/^(\d{4})-\d{2}-\d{2}/.exec(date)?.[1]);

/**
 * The public holidays of a country or a part of it: `holidays("FR", 2027)`, or from one date to another:
 * `holidays("DE-BY", { from: "2026-12-01", to: "2027-02-28" })`. In order, and two on the same day are two.
 */
export function holidays(
  place: string,
  when: number | { from: string; to: string },
  { language, halfDays = false }: HolidaysAsked = {},
): Holiday[] {
  const { from, to } =
    typeof when === "number" ? { from: `${when}-01-01`, to: `${when}-12-31` } : when;
  const [first, last] = [yearOf(from), yearOf(to)];
  if (!(last - first <= 100))
    throw new RangeError(
      'holidays needs a year, or two dates: { from: "2027-01-01", to: "2027-03-31" }',
    );
  const all: Holiday[] = [];
  // One that lasts over New Year begins in the year before.
  for (let year = first - 1; year <= last; year++) all.push(...ofYear(place, year, language));
  return all
    .filter((one) => one.date >= from.slice(0, 10) && one.date <= to.slice(0, 10))
    .filter((one) => halfDays || !one.from)
    .toSorted((one, other) => one.date.localeCompare(other.date));
}
