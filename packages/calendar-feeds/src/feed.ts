import { SawhorseError } from "sawhorse";

/** What is asked for: pass it on, and add what you need, such as `with`. */
export interface These {
  where: any;
  order?: any;
  limit?: number;
}
type Listing<R> = (these: These) => Promise<readonly R[]>;
/** What stands in the calendar for a record. */
export interface CalendarItem {
  title: string;
  text?: string | null | undefined;
  /** Where it is. An address opens in the map of a phone. */
  place?: string | null | undefined;
  /** The page about it: `/shifts/12`. */
  page?: string | undefined;
  /** It stays there, struck out, so that everybody sees that it is off. */
  cancelled?: boolean | undefined;
}
/** A record, with the fields that hold a day or a time. */
type Timed<F extends string> = { id: string; created: string } & {
  [K in F]?: string | null | undefined;
};
/** A calendar made of records. */
export interface CalendarFeedOptions<R, F extends string = string, T extends string = string> {
  /** The end of its address: `/api/calendar-feeds/shifts.ics`. */
  name: string;
  /** What it is called in the calendar app. */
  title: string;
  /** The model, or how to read it when more comes along: `(these) => shift.list({ ...these, with: { place: true } })`. */
  of: Listing<R> | { list: Listing<R> };
  /** The field in which it begins. One of `field.date()` makes whole days. */
  from: F & NoInfer<keyof R>;
  /** The field in which it ends. Of whole days, the last one. */
  to?: (T & NoInfer<keyof R>) | undefined;
  /** How long it takes, where no end is said. Left out: 60. */
  minutes?: number;
  item: (one: R) => CalendarItem | Promise<CalendarItem>;
  /** How far back it goes, in days. Left out: 90. */
  days?: number;
}
/** One event, with its times settled. */
export interface Event extends CalendarItem {
  id: string;
  created: string;
  start: Date;
  end: Date;
  allDay: boolean;
}
/** What `calendarFeed()` gives. */
export interface CalendarFeed {
  readonly name: string;
  readonly title: string;
  /** All of it that whoever asks may read, or only this one. */
  events: (id?: string) => Promise<Event[]>;
}

const DAY = 86_400_000;
/** More than that, no calendar app shows well. */
const MOST = 2000;
const isDay = (said: string): boolean => /^\d{4}-\d\d-\d\d$/.test(said);

/** From when to when. Of whole days a calendar wants the day after the last. */
function timesOf(from: string, to: string | null | undefined, minutes: number) {
  const start = new Date(from);
  const allDay = isDay(from);
  const last = to ? new Date(to) : start;
  if (allDay) return { start, end: new Date(Math.max(+start, +last) + DAY), allDay };
  const end = to && +last >= +start ? last : new Date(+start + minutes * 60_000);
  return { start, end, allDay };
}

/** Describes a calendar that people follow in their own calendar app. It stands in `feeds` of `calendarFeeds()`. */
export function calendarFeed<R extends Timed<F | T>, F extends string, T extends string = never>(
  options: CalendarFeedOptions<R, F, T>,
): CalendarFeed {
  const { name, title, of, from, to, minutes = 60, item, days = 90 } = options;
  if (!/^[\w-]+$/.test(name))
    throw new SawhorseError(
      "not_configured",
      `"${name}" can't stand in an address. Name a calendar with letters, digits and dashes.`,
    );
  const list: Listing<R> = typeof of === "function" ? of : (these) => of.list(these);
  const eventOf = async (one: R): Promise<Event[]> => {
    const begins = one[from] as string | null | undefined;
    // Something without a time yet stands in no calendar.
    if (!begins) return [];
    const times = timesOf(begins, to && (one[to] as string | null), minutes);
    return [{ ...(await item(one)), id: one.id, created: one.created, ...times }];
  };
  return {
    name,
    title,
    events: async (id) => {
      const since = new Date(Date.now() - days * DAY).toISOString().slice(0, 10);
      const rows = await list(
        id ? { where: { id } } : { where: { [from]: { from: since } }, order: from, limit: MOST },
      );
      return (await Promise.all(rows.map(eventOf))).flat();
    },
  };
}
