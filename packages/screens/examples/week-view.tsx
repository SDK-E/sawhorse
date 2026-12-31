import { Button } from "react-aria-components";

const css = `
.week{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);position:relative}
.week small{display:block;padding-bottom:8px;font-size:min(var(--s-small),4cqi)}
.week [aria-current] small{color:var(--s-text-color);font-weight:var(--s-strong)}
.week ol{position:relative;height:calc(var(--hours)*24px + 1px);list-style:none;background:repeating-linear-gradient(var(--s-border) 0 1px,#0000 1px 24px)}
.week li{position:absolute;inset-inline:0 4px;top:calc(var(--at)*24px + 1px);height:calc(var(--long)*24px - 1px)}
.week button{width:100%;height:100%;overflow:hidden;padding:2px 7px;border-inline-start:3px solid var(--s-text-color);border-radius:4px;background:var(--s-subtle);font-size:min(var(--s-small),4cqi);line-height:1.2;text-align:start}
.week>i{position:absolute;inset-inline:0;bottom:calc((var(--hours) - var(--at))*24px);border-top:2px solid var(--s-text-color);pointer-events:none}`;

export interface WeekEntry {
  id: string;
  title: string;
  /** Hours of the day: 9.5 is half past nine. */
  from: number;
  to: number;
}
export interface WeekViewProps {
  days: readonly { id: string; label: string; today?: boolean; entries: readonly WeekEntry[] }[];
  /** The first and the last hour that show. */
  from?: number;
  to?: number;
  /** The hour it is, for the line across. */
  now?: number;
  onOpen: (id: string) => void;
}

const clock = (hour: number): string =>
  `${Math.floor(hour)}:${String(Math.round((hour % 1) * 60)).padStart(2, "0")}`;
const vars = (values: Record<string, number>): Record<string, number> =>
  Object.fromEntries(Object.entries(values).map(([name, value]) => [`--${name}`, value]));

/** Some days beside each other, each with what stands in its hours. Read aloud, it is a list for each day. */
export const WeekView = ({ days, from = 8, to = 18, now, onOpen }: WeekViewProps) => (
  <div style={{ containerType: "inline-size" }}>
    <div className="week" style={vars({ hours: to - from })}>
      <style href="week" precedence="default">
        {css}
      </style>
      {days.map(({ id, label, today, entries }) => (
        <section key={id} aria-label={label} aria-current={today ? "date" : undefined}>
          <small>{label}</small>
          <ol>
            {entries.map((entry) => (
              <li
                key={entry.id}
                style={vars({ at: entry.from - from, long: entry.to - entry.from })}
              >
                <Button
                  aria-label={`${entry.title}, ${clock(entry.from)} – ${clock(entry.to)}`}
                  onPress={() => onOpen(entry.id)}
                >
                  {entry.title}
                </Button>
              </li>
            ))}
          </ol>
        </section>
      ))}
      {now !== undefined && <i style={vars({ at: now - from })} />}
    </div>
  </div>
);
