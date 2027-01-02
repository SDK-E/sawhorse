/** A period as the groups of a model name it: `2027-01-31T14:05`, `2027-01-31T14`, `2027-01-31`, `2027-W04`, `2027-01`, `2027-Q1`, `2027`. */
type Step = "minute" | "hour" | "day" | "week" | "month" | "quarter" | "year";
const DAY = 86_400_000;
const SHORT = { minute: 60_000, hour: 3_600_000, day: DAY, week: 7 * DAY };
/** More than that no screen can show. */
const MOST = 1500;

const stepOf = (key: string): Step => {
  if (key.includes("W")) return "week";
  if (key.includes("Q")) return "quarter";
  return ({ 4: "year", 7: "month", 13: "hour", 16: "minute" } as const)[key.length] ?? "day";
};
const day = (year: number, month: number, date: number): Date =>
  new Date(Date.UTC(year, month, date));
/** The Monday of the week in which this day is. */
const mondayOf = (one: Date): Date => new Date(+one - ((one.getUTCDay() + 6) % 7) * DAY);

/** The first day of a period. */
function startOf(key: string): Date {
  const step = stepOf(key);
  if (step === "hour" || step === "minute") return new Date(`${key.padEnd(16, ":00")}Z`);
  const year = Number(key.slice(0, 4));
  // The fourth of January is always in the first week.
  if (step === "week")
    return new Date(+mondayOf(day(year, 0, 4)) + (Number(key.slice(6)) - 1) * 7 * DAY);
  if (step === "quarter") return day(year, (Number(key.slice(6)) - 1) * 3, 1);
  return day(year, Number(key.slice(5, 7) || 1) - 1, Number(key.slice(8) || 1));
}

function keyOf(start: Date, step: Step): string {
  const written = start.toISOString().slice(0, 16);
  if (step === "quarter") return `${written.slice(0, 4)}-Q${start.getUTCMonth() / 3 + 1}`;
  if (step !== "week")
    return written.slice(0, { minute: 16, hour: 13, day: 10, month: 7, year: 4 }[step]);
  // A week belongs to the year of its Thursday.
  const year = new Date(+start + 3 * DAY).getUTCFullYear();
  const week = Math.round((+start - +mondayOf(day(year, 0, 4))) / DAY / 7) + 1;
  return `${year}-W${String(week).padStart(2, "0")}`;
}

/** The first day of the next one. */
function after(start: Date, step: Step): Date {
  if (step in SHORT) return new Date(+start + SHORT[step as keyof typeof SHORT]);
  const months = { month: 1, quarter: 3, year: 12 }[step as "month"];
  return day(start.getUTCFullYear(), start.getUTCMonth() + months, 1);
}

/** All periods from one to another. Undefined when they are too many to draw. */
export function periodsFrom(first: string, last: string): string[] | undefined {
  const [step, end] = [stepOf(first), +startOf(last)];
  const keys: string[] = [];
  for (let at = startOf(first); +at <= end; at = after(at, step)) {
    if (keys.length === MOST) return undefined;
    keys.push(keyOf(at, step));
  }
  return keys;
}

/** Of hours and minutes only round ones are written. */
const ROUND = [1, 2, 5, 10, 15, 30, 60, 120, 180, 240, 360, 720, 1440, 2880, 10_080, 43_200];
/** Which periods have words under them, so that not more than `most` stand there. */
export function wordedOf(keys: readonly string[], most: number): number[] {
  const unit = { hour: 60, minute: 1 }[stepOf(keys[0] ?? "") as "hour"];
  const each = Math.ceil(keys.length / most);
  const round = unit && (ROUND.find((one) => one >= each * unit) ?? each * unit);
  return keys.flatMap((key, at) =>
    (round ? (+startOf(key) / 60_000) % round : at % each) === 0 ? at : [],
  );
}

/** Writes periods in a language: short under a chart, whole beside a number. */
export function writerOf(language: string) {
  const format = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(language, { ...options, timeZone: "UTC" });
  const write = (key: string, options: Intl.DateTimeFormatOptions): string => {
    const [step, start] = [stepOf(key), startOf(key)];
    if (step !== "week" && step !== "quarter") return format(options).format(start);
    const range = format(options).formatRange(start, new Date(+after(start, step) - DAY));
    // A server and a browser differ in how narrow these spaces are.
    return range.replaceAll(/\s/g, " ");
  };
  const month = { month: "short" } as const;
  const clock = { hour: "2-digit", minute: "2-digit" } as const;
  const isTwelve = format(clock).resolvedOptions().hour12;
  /** "6 AM" is enough, but "06" wouldn't be. */
  const clockOf = (key: string) =>
    isTwelve && /T..(:00)?$/.test(key) ? ({ hour: "numeric" } as const) : clock;
  return {
    /** With the year on a line of its own where it begins: where the one `before` has another. */
    short: (key: string, before?: string): string[] => {
      const [step, year] = [stepOf(key), format({ year: "numeric" }).format(startOf(key))];
      if (step === "year") return [year];
      if (step === "hour" || step === "minute") {
        const time = write(key, clockOf(key));
        const isSame = before?.slice(0, 10) === key.slice(0, 10);
        return isSame ? [time] : [time, write(key, { ...month, day: "numeric" })];
      }
      const isNew = !before || startOf(before).getUTCFullYear() !== startOf(key).getUTCFullYear();
      const isDay = step === "day" || step === "week";
      // A week is called by its Monday here, or nothing else would fit.
      const said = isDay
        ? format({ ...month, day: "numeric" }).format(startOf(key))
        : write(key, month);
      return isNew ? [said, year] : [said];
    },
    whole: (key: string): string => {
      const step = stepOf(key);
      const year = { year: "numeric" } as const;
      if (step === "year") return write(key, year);
      if (step === "month") return write(key, { ...year, month: "long" });
      if (step === "quarter") return write(key, { ...year, ...month });
      const isShort = step === "hour" || step === "minute";
      const of = { ...year, month: step === "week" ? "short" : "long", day: "numeric" } as const;
      return write(key, isShort ? { ...of, ...clock } : of);
    },
  };
}
