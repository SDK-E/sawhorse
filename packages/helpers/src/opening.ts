import { addDays, addMinutes, isDate, localDate, read, weekday, zonedTime } from "./dates.ts";

/** From one time to another, or from one date to another. Of dates, the last one belongs to it. */
export interface Range {
  from: string;
  to: string;
}
/** When something is open, on the clock of the place where it is. */
export interface OpeningHours {
  /** By day of the week, Monday is 1: `{ 1: ["09:00-12:30", "14:00-18:00"] }`. After midnight: `"20:00-02:00"`. */
  week: Readonly<Partial<Record<number, readonly string[]>>>;
  /** Dates with other hours: `{ "2026-12-24": ["09:00-12:00"], "2026-12-25": [] }`. */
  except?: Readonly<Record<string, readonly string[]>> | undefined;
  /** `"Europe/Paris"` */
  zone: string;
}
/** Which free times one wants. */
export interface SlotsAsked extends Range {
  /** How long one takes. */
  minutes: number;
  /** What is taken already. */
  busy?: readonly Range[] | undefined;
  /** How many minutes from one beginning to the next. Left out: as long as one takes. */
  step?: number | undefined;
  /** So many minutes stay free before and after what is taken. */
  pause?: number | undefined;
}

const endOf = (to: string): number => (isDate(to) ? read(addDays(to, 1)) : read(to));

/**
 * Whether two have a moment in common. One that begins when the other ends doesn't.
 * @example overlaps({ from: "2026-07-01", to: "2026-07-05" }, { from: "2026-07-05", to: "2026-07-08" }) // true
 */
export const overlaps = (one: Range, other: Range): boolean =>
  read(one.from) < endOf(other.to) && read(other.from) < endOf(one.to);

/**
 * In order, and those that overlap or touch as one.
 * @example mergeRanges([{ from: "2026-07-04", to: "2026-07-08" }, { from: "2026-07-01", to: "2026-07-03" }]) // [{ from: "2026-07-01", to: "2026-07-08" }]
 */
export function mergeRanges(all: readonly Range[]): Range[] {
  const merged: Range[] = [];
  for (const { from, to } of all.toSorted((a, b) => read(a.from) - read(b.from))) {
    const last = merged.at(-1);
    if (!last || read(from) > endOf(last.to)) merged.push({ from, to });
    else if (endOf(to) > endOf(last.to)) last.to = to;
  }
  return merged;
}

const HOURS = /^((?:[01]\d|2[0-3]):[0-5]\d)-((?:[01]\d|2[0-3]):[0-5]\d|24:00)$/;
function timesOn(date: string, { week, except = {}, zone }: OpeningHours): Range[] {
  return (except[date] ?? week[weekday(date)] ?? []).map((hours) => {
    const [, from, to] = HOURS.exec(hours) ?? [];
    if (!from || !to)
      throw new RangeError(
        `"${hours}" are no opening hours. Write "09:00-12:30", with two digits each.`,
      );
    const isNext = to === "24:00" || to <= from;
    return {
      from: zonedTime(date, from, zone),
      to: zonedTime(isNext ? addDays(date, 1) : date, to === "24:00" ? "00:00" : to, zone),
    };
  });
}
/** The whole openings that reach into these days, also the one that began the evening before. */
function openings(hours: OpeningHours, { from, to }: Range): Range[] {
  const last = localDate(to, hours.zone);
  const all: Range[] = [];
  for (let date = addDays(localDate(from, hours.zone), -1); date <= last; date = addDays(date, 1))
    all.push(...timesOn(date, hours));
  return mergeRanges(all);
}
/**
 * A day, or from one to another, as the moments at which it begins and is over there. So one asks for all that happens on it. A time stays what it is.
 * @example wholeDays("2026-07-01", "Europe/Paris") // { from: "2026-06-30T22:00:00.000Z", to: "2026-07-01T22:00:00.000Z" }
 */
export function wholeDays(days: string | Range, zone?: string): Range {
  const { from, to } = typeof days === "string" ? { from: days, to: days } : days;
  return {
    from: isDate(from) ? zonedTime(from, "00:00", zone) : from,
    to: isDate(to) ? zonedTime(addDays(to, 1), "00:00", zone) : to,
  };
}

/**
 * Whether it is open at a time.
 * @example isOpen({ week: { 4: ["09:00-18:00"] }, zone: "Europe/Paris" }, "2026-12-31T09:30:00Z") // true
 */
export const isOpen = (hours: OpeningHours, time: string): boolean =>
  openings(hours, { from: time, to: time }).some(
    ({ from, to }) => read(from) <= read(time) && read(time) < read(to),
  );

/**
 * When it is open, from one time or date to another. Right also on days when the clocks change.
 * @example openTimes({ week: { 4: ["09:00-18:00"] }, zone: "Europe/Paris" }, { from: "2026-12-28", to: "2027-01-03" }) // [{ from: "2026-12-31T08:00:00.000Z", to: "2026-12-31T17:00:00.000Z" }]
 */
export function openTimes(hours: OpeningHours, asked: Range): Range[] {
  const { from, to } = wholeDays(asked, hours.zone);
  return openings(hours, asked)
    .map((one) => ({
      from: read(one.from) < read(from) ? from : one.from,
      to: read(one.to) > read(to) ? to : one.to,
    }))
    .filter((one) => read(one.from) < read(one.to));
}

/**
 * The times at which something that takes so long can still begin: it is open, and nothing else is there.
 * @example freeSlots({ week: { 4: ["09:00-11:00"] }, zone: "UTC" }, { from: "2026-12-31", to: "2026-12-31", minutes: 60, busy: [{ from: "2026-12-31T09:00:00Z", to: "2026-12-31T10:00:00Z" }] }) // [{ from: "2026-12-31T10:00:00.000Z", to: "2026-12-31T11:00:00.000Z" }]
 */
export function freeSlots(hours: OpeningHours, asked: SlotsAsked): Range[] {
  const { minutes, busy = [], step = minutes, pause = 0 } = asked;
  if (!(minutes > 0 && step > 0))
    throw new RangeError("freeSlots needs minutes and step to be more than 0.");
  const { from, to } = wholeDays(asked, hours.zone);
  const taken = busy.map((one) => {
    const its = wholeDays(one, hours.zone);
    return { from: addMinutes(its.from, -pause), to: addMinutes(its.to, pause) };
  });
  const free: Range[] = [];
  for (const open of openings(hours, asked))
    for (let at = open.from; ; at = addMinutes(at, step)) {
      const slot = { from: at, to: addMinutes(at, minutes) };
      if (read(slot.to) > Math.min(read(open.to), read(to))) break;
      if (read(at) >= read(from) && !taken.some((one) => overlaps(one, slot))) free.push(slot);
    }
  return free;
}
