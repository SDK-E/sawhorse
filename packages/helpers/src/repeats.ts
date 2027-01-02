import {
  addDays,
  addMonths,
  addYears,
  dateRange,
  endOfMonth,
  localDate,
  startOfMonth,
  startOfWeek,
  weekday,
} from "./dates.ts";

/** How something comes again. */
export interface Repeat {
  every: "day" | "week" | "month" | "year";
  /** 2 for every second one. Left out: each. */
  interval?: number | undefined;
  /** Only on these days of the week, Monday is 1. Left out: for weeks, the one of the first date. */
  weekdays?: readonly number[] | undefined;
  /** Of months with `weekdays`: 2 for the second of them in the month, -1 for the last. */
  nth?: number | undefined;
  /** Of months: this day, -1 for the last. Left out: that of the first date. */
  monthDay?: number | undefined;
  /** The last date on which it may happen. */
  until?: string | undefined;
  /** How many times it happens. */
  count?: number | undefined;
}
/** Which of them one wants. */
export interface RepeatsAsked {
  from?: string | undefined;
  /** Up to and with this date. Needed when the repeat itself has no end. */
  to?: string | undefined;
  /** Dates on which it doesn't happen this time. They count in `count`. */
  except?: readonly string[] | undefined;
}

const isCount = (many: number): boolean => Number.isInteger(many) && many > 0;
const isWeekday = (day: number): boolean => isCount(day) && day <= 7;
/** What can go wrong in one, and how to write it. */
const FAULTS: readonly (readonly [isWrong: (repeat: Repeat) => boolean, why: string])[] = [
  [({ interval = 1 }) => !(isCount(interval) && interval <= 1000), "interval is from 1 to 1000."],
  [({ count = 1 }) => !isCount(count), "count is 1, 2, 3 and so on."],
  [
    ({ weekdays = [1] }) => weekdays.length === 0 || !weekdays.every(isWeekday),
    "weekdays are numbers from 1 for Monday to 7 for Sunday.",
  ],
  [
    ({ every, weekdays }) => every === "year" && weekdays !== undefined,
    "weekdays are for days, weeks and months.",
  ],
  [
    ({ every, weekdays, nth }) =>
      nth !== undefined && !(every === "month" && weekdays && [-1, 1, 2, 3, 4, 5].includes(nth)),
    'nth needs every: "month" and weekdays. 2 is the second, -1 the last.',
  ],
  [
    ({ monthDay = 1 }) => monthDay !== -1 && !(isCount(monthDay) && monthDay <= 31),
    "monthDay is from 1 to 31, or -1 for the last day.",
  ],
  [
    ({ every, weekdays, monthDay }) => monthDay !== undefined && (every !== "month" || !!weekdays),
    'monthDay needs every: "month" and no weekdays.',
  ],
];
/** Refuses what can't be, before anything is counted. */
export function checkRepeat(repeat: Repeat): void {
  const why = FAULTS.find(([isWrong]) => isWrong(repeat))?.[1];
  if (why) throw new RangeError(`This repeat can't be: ${why}`);
}

/** The dates of the month that begins here. */
function inMonth(month: string, day: number, { weekdays, nth, monthDay = day }: Repeat): string[] {
  const all = dateRange(month, endOfMonth(month));
  if (!weekdays)
    return [all.at(monthDay > 0 ? monthDay - 1 : monthDay)].filter((one) => one !== undefined);
  const fit = all.filter((date) => weekdays.includes(weekday(date)));
  if (nth === undefined) return fit;
  const each = weekdays.map((one) => fit.filter((date) => weekday(date) === one));
  return each.flatMap((dates) => dates.at(nth > 0 ? nth - 1 : nth) ?? []).toSorted();
}
/** The dates that may be in one turn: of one day, week, month or year. */
function inTurn(first: string, many: number, repeat: Repeat): { begins: string; dates: string[] } {
  const { every, weekdays = [weekday(first)] } = repeat;
  if (every === "day") {
    const date = addDays(first, many);
    return {
      begins: date,
      dates: !repeat.weekdays || weekdays.includes(weekday(date)) ? [date] : [],
    };
  }
  if (every === "week") {
    const begins = addDays(startOfWeek(first), many * 7);
    return {
      begins,
      dates: dateRange(begins, addDays(begins, 6)).filter((date) =>
        weekdays.includes(weekday(date)),
      ),
    };
  }
  if (every === "month") {
    const begins = addMonths(startOfMonth(first), many);
    return { begins, dates: inMonth(begins, Number(first.slice(8)), repeat) };
  }
  const date = addYears(first, many);
  return {
    begins: `${date.slice(0, 4)}-01-01`,
    dates: date.slice(5) === first.slice(5) ? [date] : [],
  };
}

/** All dates of a repeat, one after the other, up to a last one. */
function* datesOf(first: string, repeat: Repeat, last: string): Generator<string> {
  const { interval = 1, count = Infinity } = repeat;
  let many = 0;
  for (let turn = 0; ; turn += interval) {
    const { begins, dates } = inTurn(first, turn, repeat);
    if (begins > last) return;
    for (const date of dates.filter((one) => one >= first)) {
      if (date > last) return;
      yield date;
      if (++many === count) return;
    }
  }
}
/** Nothing is looked for after it: dates have four digits for their year. */
const NEVER = "9000-01-01";

/**
 * The dates on which something comes again, as calendars count them: a month without a 31st is passed over, and the
 * first date counts only when it fits. With a clock: `zonedTime(date, "09:30", zone)` for each.
 * @example recurringDates("2027-01-04", { every: "week", weekdays: [1, 3], count: 3 }) // ["2027-01-04", "2027-01-06", "2027-01-11"]
 * @example recurringDates("2027-01-31", { every: "month", monthDay: -1 }, { to: "2027-03-31" }) // ["2027-01-31", "2027-02-28", "2027-03-31"]
 */
export function recurringDates(
  first: string,
  repeat: Repeat,
  { from = first, to, except = [] }: RepeatsAsked = {},
): string[] {
  checkRepeat(repeat);
  const ends = [to, repeat.until].filter((one) => one !== undefined).map((one) => localDate(one));
  if (ends.length === 0 && repeat.count === undefined)
    throw new RangeError(
      'This repeat never ends. Say up to when: recurringDates(first, repeat, { to: "2027-12-31" })',
    );
  const begins = localDate(from);
  const all = datesOf(localDate(first), repeat, [...ends, NEVER].toSorted()[0]!);
  return [...all].filter((date) => date >= begins && !except.includes(date));
}
