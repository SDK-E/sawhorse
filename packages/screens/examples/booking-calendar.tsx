import {
  addDays,
  dateRange,
  formatDate,
  formatDateRange,
  formatTime,
  freeSlots,
  localDate,
  localTime,
  now as clock,
  startOfWeek,
  zonedTime,
  type OpeningHours,
  type Range,
} from "@sdk-e/sawhorse-helpers";
import { useState, type CSSProperties, type KeyboardEvent } from "react";

const css = `
.booking{container-type:inline-size;display:grid;gap:var(--s-gap-md)}
.booking header{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.booking header h2{flex:1 1 auto;font-size:var(--s-medium);font-weight:var(--s-strong)}
.booking button{font:inherit;color:inherit}
.booking header button,.booking nav button{text-align:center;min-width:44px;min-height:44px;padding:0 12px;border-radius:var(--s-button-radius);background:var(--s-subtle)}
.booking header button:disabled{opacity:.4}
.booking nav{display:none;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px}
.booking nav button{padding:4px 0;border-radius:var(--s-field-radius);line-height:1.25;text-align:center}
.booking nav small{display:block;color:inherit;font-size:12px}
.booking nav [aria-pressed=true]{background:var(--s-accent);color:var(--s-on-accent)}
.booking-week{--hour:36px;display:grid;grid-template-columns:auto repeat(7,minmax(calc(var(--places)*40px),1fr));gap:0 8px;overflow-x:auto;padding-bottom:4px}
.booking-week h3{font-size:var(--s-small);font-weight:var(--s-strong);white-space:nowrap}
.booking-week [aria-current] h3{text-decoration:underline 3px;text-underline-offset:5px}
.booking-week section{display:grid;grid-template-rows:28px auto;min-width:0}
.booking-lanes{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:3px}
.booking-lanes h4{overflow:hidden;height:24px;color:var(--s-muted);font-size:12px;font-weight:var(--s-regular);text-overflow:ellipsis;white-space:nowrap}
.booking ol{position:relative;height:calc(var(--hours)*var(--hour));margin:0;padding:0;list-style:none;border-radius:6px;background:repeating-linear-gradient(135deg,var(--s-subtle) 0 5px,transparent 5px 10px)}
.booking ol>*{position:absolute;inset-inline:0;top:calc(var(--at)*var(--hour));height:calc(var(--long)*var(--hour) - 2px)}
.booking .times{background:none;width:max-content;color:var(--s-muted);font-size:12px;font-variant-numeric:tabular-nums}
.booking .times>*{position:static;height:var(--hour);line-height:1}
.booking li:focus-within{z-index:1}
.booking li>*{display:flex;align-items:flex-start;box-sizing:border-box;width:100%;height:100%;overflow:hidden;padding:2px 4px;border-radius:5px;font-size:12px;line-height:1.3;white-space:nowrap}
.booking .free{align-items:center;justify-content:center;padding:0;border:1px solid var(--s-border);background:var(--s-background);color:transparent}
.booking .free:hover,.booking .free:focus-visible{border-color:var(--s-accent);background:var(--s-accent);color:var(--s-on-accent)}
.booking .taken{background:var(--s-subtle);border:1px solid var(--s-border);color:var(--s-muted)}
.booking .taken[data-mine]{border-color:var(--s-text-color);background:var(--s-text-color);color:var(--s-background);font-weight:var(--s-strong)}
@container (max-width:760px){
.booking nav{display:grid}
.booking-week{--hour:52px;grid-template-columns:auto minmax(0,1fr)}
.booking-week section:not([data-chosen]){display:none}
.booking header h2{flex-basis:100%}
.booking header button:nth-of-type(2){flex:1}
.booking li>*{padding:6px 8px;font-size:14px}
.booking .free{color:var(--s-text-color)}
}`;

/** One that is booked already. Send a visitor only "Taken" for what belongs to others, and no `id`. */
export interface Booked extends Range {
  /** Without one it can't be pressed. */
  id?: string;
  title: string;
  /** Theirs stands out. */
  mine?: boolean;
}
/** A free time that was chosen. `until` is how long it could be at most. */
export interface Chosen extends Range {
  place: string;
  until: string;
}
interface Place {
  id: string;
  title: string;
  booked: readonly Booked[];
}
export interface BookingCalendarProps {
  /** What one can book: rooms, courts, people. */
  places: readonly Place[];
  /** When it is open, and in which time zone that is: `{ week: { 1: ["09:00-18:00"] }, zone: "Europe/Paris" }`. */
  hours: OpeningHours;
  /** How long one takes. */
  minutes?: number;
  /** The day that is looked at, 2027-01-15. Its whole week shows, and on a phone this day alone. */
  day: string;
  onDay: (day: string) => void;
  /** What is over can't be booked. Give `useNow()`, and the hours go as they pass. */
  now?: string;
  onFree: (chosen: Chosen) => void;
  onBooked?: (id: string) => void;
  words?: Partial<typeof WORDS>;
}
const WORDS = {
  before: "The week before",
  after: "The next week",
  today: "Today",
  free: "free",
  none: "Nothing is free in this week.",
};

const hourOf = (time: string, zone: string): number => {
  const [hour = 0, minute = 0] = localTime(time, zone).split(":").map(Number);
  return hour + minute / 60;
};
/** The first and the last hour at which it is ever open. */
const spanOf = ({ week, except = {} }: OpeningHours): [number, number] => {
  const all = [...Object.values(week), ...Object.values(except)].flatMap((day) => day ?? []);
  const ends = all.map((one) => one.split("-").map((at) => Number.parseInt(at, 10)) as [number, number]);
  const isLate = all.some((one) => one.slice(6) <= one.slice(0, 5));
  const last = all.map((one, i) => ends[i]![1] + (one.endsWith(":00") ? 0 : 1));
  return [Math.min(24, ...ends.map(([from]) => from)), isLate ? 24 : Math.max(0, ...last)];
};
const pad = (hour: number): string => String(hour).padStart(2, "0");
/** "9 AM" or "9:30 AM", as the reader writes it. */
const hourSaid = (time: string, zone: string): string =>
  localTime(time, zone).endsWith(":00")
    ? formatDate(time, { hour: "numeric" }, { zone })
    : formatTime(time, { zone });
const vars = (values: Record<string, number | string>) =>
  Object.fromEntries(Object.entries(values).map(([name, value]) => [`--${name}`, value])) as CSSProperties;

/** With the arrows to the next one in this direction, so that the Tab key needs to stop here only once. */
function move(event: KeyboardEvent<HTMLElement>): void {
  const [x, y] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key] ?? [0, 0];
  if (!x && !y) return;
  event.preventDefault();
  const here = (event.target as HTMLElement).getBoundingClientRect();
  const far = (one: Element): number => {
    const at = one.getBoundingClientRect();
    const [along, aside] = x ? [(at.x - here.x) * x, at.y - here.y] : [(at.y - here.y) * y!, at.x - here.x];
    return at.width > 0 && along > 1 ? along + Math.abs(aside) * 50 : Infinity;
  };
  const all = [...event.currentTarget.querySelectorAll<HTMLElement>("li > button")];
  const next = all.reduce((best, one) => (far(one) < far(best) ? one : best), event.target as HTMLElement);
  next.focus();
}

/** How long it stays free from there. */
function untilOf(free: readonly Range[], slot: Range): string {
  const next = free.find(({ from }) => from === slot.to);
  return next ? untilOf(free, next) : slot.to;
}

interface LaneProps {
  place: Place;
  free: readonly Chosen[];
  date: string;
  zone: string;
  span: readonly [number, number];
  /** The one free time that the Tab key goes to. */
  stop: string | undefined;
  onFocus: (key: string) => void;
  onFree: (chosen: Chosen) => void;
  onBooked: ((id: string) => void) | undefined;
  word: string;
}
const keyOf = ({ place, from }: Chosen): string => `${place} ${from}`;

/** One room on one day: what is free and what is taken, in the order of the clock. */
function Lane({ place, free, date, zone, span, stop, ...on }: LaneProps) {
  const time = (at: string) => formatTime(at, { zone });
  const day = formatDate(date, "full");
  const where = ({ from, to }: Range) => {
    const starts = localDate(from, zone) < date ? span[0] : Math.max(span[0], hourOf(from, zone));
    const ends = localDate(to, zone) > date ? span[1] : Math.min(span[1], hourOf(to, zone));
    return vars({ at: starts - span[0], long: Math.max(0.25, ends - starts) });
  };
  const isHere = ({ from, to }: Range) =>
    localDate(from, zone) <= date && date <= localDate(to, zone);
  const all = [...free.filter(isHere), ...place.booked.filter(isHere)];
  const items = all.toSorted((a, b) => Date.parse(a.from) - Date.parse(b.from));
  return (
    <ol aria-label={place.title}>
      {items.map((one) => (
        <li key={one.from} style={where(one)}>
          {"place" in one ? (
            <button
              type="button"
              className="free"
              tabIndex={keyOf(one) === stop ? 0 : -1}
              aria-label={`${place.title}, ${day}, ${time(one.from)}, ${on.word}`}
              onFocus={() => on.onFocus(keyOf(one))}
              onClick={() => on.onFree(one)}
            >
              {hourSaid(one.from, zone)}
            </button>
          ) : (
            <Taken one={one} said={`${time(one.from)} – ${time(one.to)}`} onBooked={on.onBooked} />
          )}
        </li>
      ))}
    </ol>
  );
}

function Taken({ one, said, onBooked }: Pick<LaneProps, "onBooked"> & { one: Booked; said: string }) {
  const { id, title, mine } = one;
  const how = { className: "taken", "data-mine": mine || undefined, title: `${title}, ${said}` };
  if (!id || !onBooked) return <span {...how}>{title}</span>;
  return (
    <button type="button" {...how} aria-label={how.title} onClick={() => onBooked(id)}>
      {title}
    </button>
  );
}

/** From week to week, and on a phone from day to day. */
function Ways({ day, now, onDay, words }: Pick<BookingCalendarProps, "day" | "onDay"> & { now: string; words: typeof WORDS }) {
  const monday = startOfWeek(day);
  const sunday = addDays(monday, 6);
  return (
    <>
      <header>
        <h2 aria-live="polite">{formatDateRange(monday, sunday, "long")}</h2>
        <button type="button" aria-label={words.before} disabled={monday <= now} onClick={() => onDay(addDays(day, -7))}>
          ←
        </button>
        <button type="button" onClick={() => onDay(now)}>
          {words.today}
        </button>
        <button type="button" aria-label={words.after} onClick={() => onDay(addDays(day, 7))}>
          →
        </button>
      </header>
      <nav>
        {dateRange(monday, sunday).map((date) => (
          <button key={date} type="button" aria-label={formatDate(date, "full")} aria-pressed={date === day} onClick={() => onDay(date)}>
            <small>{formatDate(date, { weekday: "short" })}</small>
            {Number(date.slice(8))}
          </button>
        ))}
      </nav>
    </>
  );
}

/** All that can still be booked in these days, for each place. */
const freeIn = (week: Range, { places, hours, minutes = 60, now = clock() }: BookingCalendarProps): Chosen[][] =>
  places.map(({ id, booked }) => {
    const all = freeSlots(hours, { ...week, minutes, busy: booked }).filter(
      ({ from }) => Date.parse(from) > Date.parse(now),
    );
    return all.map((slot) => ({ ...slot, place: id, until: untilOf(all, slot) }));
  });

/** A week of several rooms or people with their free times, to press one and book it. */
export function BookingCalendar(props: BookingCalendarProps) {
  const { places, hours, day, onDay, onFree, onBooked } = props;
  const { zone } = hours;
  const words = { ...WORDS, ...props.words };
  const [focused, setFocused] = useState("");
  const span = spanOf(hours);
  const many = span[1] - span[0];
  const now = localDate(props.now ?? clock(), zone);
  const week = { from: startOfWeek(day), to: addDays(startOfWeek(day), 6) };
  const free = freeIn(week, props);
  const keys = free.flat().map(keyOf);
  const onDayOf = free.flat().find(({ from }) => localDate(from, zone) === day);
  const stop = keys.includes(focused) ? focused : onDayOf ? keyOf(onDayOf) : keys[0];
  const on = { zone, span, stop, onFocus: setFocused, onFree, onBooked };
  return (
    <div className="booking" style={vars({ hours: many, places: places.length })}>
      <style href="booking" precedence="default">
        {css}
      </style>
      <Ways day={day} now={now} onDay={onDay} words={words} />
      {keys.length === 0 && <p role="status">{words.none}</p>}
      <div className="booking-week" onKeyDown={move}>
        <section aria-hidden="true" data-chosen>
          <h3>{"\u00a0"}</h3>
          <div className="booking-lanes">
            <div>
              <h4>{"\u00a0"}</h4>
              <ol className="times">
                {Array.from({ length: many }, (_, i) => (
                  <li key={i}>{hourSaid(zonedTime(day, `${pad(span[0] + i)}:00`, zone), zone)}</li>
                ))}
              </ol>
            </div>
          </div>
        </section>
        {dateRange(week.from, week.to).map((date) => (
          <section
            key={date}
            aria-label={formatDate(date, "full")}
            aria-current={date === now ? "date" : undefined}
            data-chosen={date === day || undefined}
          >
            <h3>{formatDate(date, { weekday: "short", day: "numeric" })}</h3>
            <div className="booking-lanes">
              {places.map((place, i) => (
                <div key={place.id}>
                  <h4 title={place.title}>{place.title}</h4>
                  <Lane place={place} free={free[i]!} date={date} word={words.free} {...on} />
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
