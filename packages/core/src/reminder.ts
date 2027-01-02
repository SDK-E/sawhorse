/// <reference lib="esnext" />
import type { z } from "zod";
import { make, type Action, type ActionOptions } from "./action.ts";
import type { Context } from "./context.ts";
import { SawhorseError } from "./error.ts";
import { nextOf, start, type Job, type Listener } from "./happens.ts";
import type { Model, RecordOf } from "./model.ts";
import { asKept } from "./moment.ts";
import { usualZone } from "./zone.ts";

type Unit = "minute" | "hour" | "day" | "week";
/** `"1 day"`, `"45 minutes"`, `"2 weeks"`. */
export type Span = `${number} ${Unit}` | `${number} ${Unit}s`;

export interface ReminderOptions<F extends z.ZodRawShape, O> extends Pick<
  ActionOptions<null, O>,
  "name" | "description" | "retries"
> {
  model: Model<F>;
  /** The field that says when it is: a date or a time. */
  date: keyof F & string;
  /** How long before. A list for several: `["1 week", "1 day"]`. */
  before?: Span | readonly Span[];
  /** How long after. With neither of them: at that very time. */
  after?: Span | readonly Span[];
  /** What a record has to be, when it's time. */
  where?: Parameters<Model<F>["all"]>[0];
  /** At this hour of that day: `"9:00"`. A field that is only a date needs it. */
  at?: string;
  /** Where that clock hangs: `"Europe/Paris"`. Left out: the one of the project. */
  timeZone?: string;
  /** `when` is the one of `before` or `after` that it is time for. */
  execute: (due: { record: RecordOf<F>; when: string }, context: Context) => Promise<O> | O;
}

const MINUTES: Record<Unit, number> = { minute: 1, hour: 60, day: 1440, week: 10080 };
const MINUTE = 60_000;
const DAY = MINUTES.day * MINUTE;
/** It looks every hour for what comes within this time. What changes meanwhile it hears of at once. */
const AHEAD = 2 * MINUTES.hour * MINUTE;

interface Mark {
  /** As it was written. */
  said: string;
  minutes: number;
}
function read(said: string, sign: 1 | -1, name: string): Mark {
  const [, many, unit] = /^(\d+) (minute|hour|day|week)s?$/.exec(said) ?? [];
  if (many) return { said, minutes: sign * Number(many) * MINUTES[unit as Unit] };
  throw new SawhorseError(
    "not_configured",
    `The reminder "${name}": "${said}" is no length of time. Write "1 day", "45 minutes" or "2 weeks".`,
  );
}

/** When it is time. Days are days of the calendar, so an hour that is put forward or back moves nothing. */
export function momentOf(
  value: string,
  { minutes }: Pick<Mark, "minutes">,
  at: string | undefined,
  zone: string,
): Date {
  const isDate = value.length === 10;
  const there = isDate
    ? Temporal.PlainDate.from(value).toZonedDateTime(zone)
    : Temporal.Instant.from(value).toZonedDateTimeISO(zone);
  const isDays = minutes % MINUTES.day === 0;
  const then = there.add(isDays ? { days: minutes / MINUTES.day } : { minutes });
  const exact = at === undefined ? then : then.withPlainTime(at.padStart(5, "0"));
  return new Date(exact.epochMilliseconds);
}

/** One record, and what was to be said of it. */
interface Due {
  id: string;
  date: string;
  when: string;
  minutes: number;
}
type Row = Record<string, string | null> & { id: string; created: string };

/** What was asked for, read once. */
interface Plan {
  model: Model;
  date: string;
  where: object;
  marks: Mark[];
  at: string | undefined;
  /** Asked each time: the project says it only after this was read. */
  zone: () => string;
}
function planOf(options: ReminderOptions<any, any>): Plan {
  const { name, model, date, where = {}, before = [], after = [], at, timeZone } = options;
  mustFit(options);
  const marks = [
    ...[before].flat().map((said) => read(said, -1, name)),
    ...[after].flat().map((said) => read(said, 1, name)),
  ];
  if (marks.length === 0) marks.push({ said: "", minutes: 0 });
  return { model, date, where, marks, at, zone: () => timeZone ?? usualZone() };
}

/** Puts down what is due for this record within the next hours. Said twice, it is the same call. */
async function begin(made: Action<any>, plan: Plan, row: Row): Promise<number> {
  const now = Date.now();
  const value = row[plan.date] && asKept(row[plan.date]!);
  let begun = 0;
  for (const mark of value ? plan.marks : []) {
    const due = momentOf(value!, mark, plan.at, plan.zone());
    // What is long over, and what was already over when the record was made, isn't made up for.
    if (+due > now + AHEAD || +due < Math.max(now - DAY, Date.parse(row.created))) continue;
    const input: Due = { id: row.id, date: value!, when: mark.said, minutes: mark.minutes };
    await start(made, input, { at: due, key: `${row.id} ${value} ${mark.minutes}` });
    begun++;
  }
  return begun;
}

/** Every record whose time comes soon. */
function soon({ model, date, where, marks }: Plan): Promise<Row[]> {
  const steps = marks.map(({ minutes }) => minutes * MINUTE);
  // Two days more on each side: a time zone and an hour of the day move it by less.
  const from = Date.now() - Math.max(...steps) - 2 * DAY;
  const to = Date.now() - Math.min(...steps) + 2 * DAY;
  const length = typeOf(model, date) === "date" ? 10 : undefined;
  const asText = (time: number) => new Date(time).toISOString().slice(0, length);
  const asked = { ...where, [date]: { from: asText(from), to: asText(to) } };
  return Array.fromAsync(model.each({ where: asked })) as Promise<Row[]>;
}

/** What is so now counts, and not what was so when it was put down. */
async function stillDue(plan: Plan, due: Due): Promise<Row | string> {
  const record = (await plan.model.first({ ...plan.where, id: due.id })) as Row | undefined;
  if (!record) return "no longer";
  if (asKept(record[plan.date] ?? "") !== due.date) return "moved";
  // "Tomorrow at nine" helps nobody once it is over.
  const end = { minutes: due.date.length === 10 ? MINUTES.day : 0 };
  const isOver = +momentOf(due.date, end, undefined, plan.zone()) < Date.now();
  return due.minutes < 0 && isOver ? "too late" : record;
}

/** Once for each record, before or after its date. */
export const reminder = <F extends z.ZodRawShape, O>(options: ReminderOptions<F, O>): Job => {
  const plan = planOf(options);
  const { model, execute, name, description, retries } = options;
  const fields = [options.date, ...Object.keys(plan.where)].filter(
    (one) => one in model.schema.shape,
  );
  const execution = async (input: null | { record: Row } | Due, context: Context) => {
    if (input && "record" in input) return begin(made, plan, input.record);
    if (input) {
      const record = await context.read(() => stillDue(plan, input));
      if (typeof record === "string") return record;
      return execute({ record: record as never, when: input.when }, context);
    }
    const rows = await context.read(() => soon(plan));
    let begun = 0;
    for (const row of rows) begun += await begin(made, plan, row);
    return begun;
  };
  const own = { name, description, retries, schedule: "every hour", execute: execution };
  const made: Job & Pick<Listener, "on"> = {
    ...make<Job>("job", { ...own, timeZone: "UTC" }),
    on: [model.created(), ...[...new Set(fields)].map((one) => model.changed(one))],
  };
  return made;
};

const typeOf = (model: Model, name: string) =>
  model.fields.find((field) => field.name === name)?.type;

/** Says at once what could only go wrong at night. */
function mustFit({ name, model, date, at, timeZone }: ReminderOptions<any, any>): void {
  const type = typeOf(model, date);
  const no = (why: string) => new SawhorseError("not_configured", `The reminder "${name}": ${why}`);
  if (type !== "date" && type !== "time")
    throw no(`"${date}" of "${model.name}" is neither a date nor a time.`);
  if (type === "date" && at === undefined)
    throw no(`"${date}" has no hour. Say at which one: at: "9:00".`);
  if (at !== undefined && !/^([01]?\d|2[0-3]):[0-5]\d$/.test(at))
    throw no(`"${at}" is no hour. Write "9:00".`);
  nextOf({ name, schedule: "every day at 0:00", timeZone });
}
