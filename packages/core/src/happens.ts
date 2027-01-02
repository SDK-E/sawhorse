import { Cron } from "croner";
import type { Pool, PoolClient } from "pg";
import { checked, make, type Action, type ActionOptions, type Now } from "./action.ts";
import { note, type Call } from "./call.ts";
import type { Context } from "./context.ts";
import { SawhorseError } from "./error.ts";
import { withMoments } from "./moment.ts";
import { tableOf } from "./rule.ts";
import { sql } from "./save.ts";
import { usualZone } from "./zone.ts";

export interface JobOptions<O> extends Omit<ActionOptions<null, O>, "inputSchema"> {
  /** `"every day at 8:00"`, `"every monday at 9:30"`, `"every weekday at 7:00"`, `"every 10 minutes"`, `"every hour"`, or five fields as cron has them. */
  schedule: Now<string>;
  /** Where that clock hangs: `"Europe/Paris"`. Left out: the one of the project. */
  timeZone?: string;
}
/** Something that happens by itself, at its time. */
export interface Job extends Action<null> {
  readonly schedule: string;
  /** Without it: the one of the project. */
  readonly timeZone?: string | undefined;
}

/** What runs by itself at its time. Missed ones are made up for once. */
export function job<O>(options: JobOptions<O>): Job {
  const made = make<Job>("job", options);
  // One that is asked for each time may not be known yet: it is looked at when the project starts.
  if (typeof options.schedule === "string") nextOf(made);
  return made;
}

/** An action that takes days and waits for people. */
export const workflow = <I, O, G>(options: ActionOptions<I, O, G>): Action<I, O, G> =>
  make("workflow", options);

export interface WebhookOptions<I, O> extends Omit<ActionOptions<I, O>, "roles"> {
  /** Whether it really comes from them. `body` is exactly what they sent and signed, `input` what it says, not looked at yet. It may look in the models, as the project. */
  verify: (letter: { input: any; body: string; headers: Headers }) => Promise<boolean> | boolean;
}
/** Where a company calls us. */
export type Webhook<I = any, O = any> = Action<I, O> & Pick<WebhookOptions<I, O>, "verify">;

/**
 * What happens when a company calls us.
 *
 * The same body sent twice happens once.
 */
export const webhook = <I, O>(options: WebhookOptions<I, O>): Webhook<I, O> =>
  make("webhook", options);

/** Something that can happen to a record: `repair.created()`, `repair.changed("ready")`, `repair.removed()`. */
export interface Happening<R = any> {
  readonly model: string;
  readonly what: "created" | "changed" | "removed";
  readonly field?: string;
  /** Its fields that hold a time. */
  readonly times?: readonly string[];
  /** Only for the types. */
  readonly record?: R;
}
/** What a listener is told. */
export interface News<R> {
  record: R;
  /** How it was, when it was changed. */
  before?: R;
  /** Who did it. Null: the project itself. */
  by: string | null;
}
export interface ListenerOptions<R, O> extends Pick<
  ActionOptions<News<R>, O>,
  "name" | "description" | "retries"
> {
  on: Happening<R> | readonly Happening<R>[];
  execute: (news: News<R>, context: Context) => Promise<O> | O;
}
/** Something that happens because something else did. */
export interface Listener extends Action<any> {
  readonly on: readonly Happening[];
}

/** What happens once for each change of a record, after it is saved. */
export const listener = <R, O>({ on, ...options }: ListenerOptions<R, O>): Listener => {
  const all = [on].flat() as Happening[];
  const times = new Set(all.flatMap((one) => one.times ?? []));
  const execute = (news: any, context: Context) => {
    const [record, before] = [news.record, news.before].map((one) => withMoments(one, times));
    return options.execute({ ...news, record, before }, context);
  };
  return { kind: "listener", on: all, ...options, execute };
};

export interface StartOptions {
  /** Not before this moment. Left out: now. */
  at?: Date | string;
  /** The same action is begun once for each key, whoever says it again: `reminder ${id} ${day}`. It is remembered for 30 days. */
  key?: string;
}
/**
 * Starts it once this call is saved, and doesn't wait.
 *
 * Gives its number, with a `key` that of the first time.
 */
export async function start<I>(
  action: Action<I>,
  input: I,
  options: Date | StartOptions = {},
): Promise<string> {
  const { at = new Date(), key } = options instanceof Date ? { at: options } : options;
  const given = JSON.stringify((await checked(action, input)) ?? null);
  const once = key === undefined ? "" : ", $4";
  const text = `select sawhorse.begin($1, $2, $3${once})::text as id`;
  const [row] = await sql<{ id: string }>(text, [action.name, given, at, ...(once && [key])]);
  return row!.id;
}

const DAYS = "sunday monday tuesday wednesday thursday friday saturday".split(" ");
const onDay = (day: string): string | number =>
  day === "day" ? "*" : day === "weekday" ? "1-5" : DAYS.indexOf(day);

/** In the words of cron. What isn't in these words stays as it is. */
function cronOf(schedule: string): string {
  const said = schedule.trim().toLowerCase();
  const [, many = "1", unit] = /^every (?:(\d+) )?(minute|hour)s?$/.exec(said) ?? [];
  if (unit === "minute" && 60 % Number(many) === 0) return `*/${many} * * * *`;
  if (unit === "hour" && 24 % Number(many) === 0) return `0 */${many} * * *`;
  const [, days, hour, minute] = /^every ([a-z, ]+) at (\d{1,2}):(\d\d)$/.exec(said) ?? [];
  if (!days) return said;
  const on = days.split(/,\s*| and /).map(onDay);
  return `${Number(minute)} ${Number(hour)} * * ${on.join(",")}`;
}

/** When it is due the next time after this. */
export function nextOf(
  { name, schedule, timeZone = usualZone() }: Pick<Job, "name" | "schedule" | "timeZone">,
  after = new Date(),
): Date {
  // The calendars of the world take 7 MB. Without a time zone they stay out.
  const where = timeZone === "UTC" ? { utcOffset: 0 } : { timezone: timeZone };
  try {
    const next = new Cron(cronOf(schedule), { ...where, mode: "5-part" }).nextRun(after);
    if (next) return next;
  } catch {}
  throw new SawhorseError(
    "not_configured",
    `The job "${name}": "${schedule}" in "${timeZone}" is no time. Write "every day at 8:00", "every monday at 9:30", "every 10 minutes" or "0 8 * * 1-5".`,
  );
}

const isJob = (action: Action): action is Job => "schedule" in action;
/** A reminder is a job that is also begun for one record and told of changes: then it isn't its time. */
const isOwnTime = (key: string) => !/^(once|change) /.test(key);

/** Puts down when a job is due next, after this time of it. Many programs may say it at once: it is one call. */
export async function plan(pool: Pick<Pool, "query">, action: Action, key = ""): Promise<void> {
  if (!isJob(action) || !isOwnTime(key)) return;
  // This computer's clock may be behind the database's: the same time must not come out again.
  const due = nextOf(action, new Date(Math.max(Date.now(), Date.parse(key.slice(3)) || 0)));
  const { name } = action;
  await note(pool, { name, key: `at ${due.toISOString()}`, input: null, who: null, due });
}

/** Whether the same job is still at work from last time. Then this time is left out. */
export async function isAtWork(pool: Pool, call: Call, action: Action): Promise<boolean> {
  if (!isJob(action) || !isOwnTime(call.key)) return false;
  const text =
    "select 1 from sawhorse.call where name = $1 and id < $2 and status = 'running' and parent is null and key !~ '^(once|change) '";
  return (await pool.query(text, [call.name, call.id])).rows.length > 0;
}

/** Tells the database what is listened for and when jobs are due, as the project says it now. */
export async function applyHappenings(client: PoolClient, all: readonly Action[]): Promise<void> {
  await client.query("delete from sawhorse.listener");
  for (const one of all) {
    for (const { model, what, field = null } of (one as Partial<Listener>).on ?? [])
      await client.query("insert into sawhorse.listener values ($1, $2, $3, $4)", [
        one.name,
        tableOf(model).slice(1, -1),
        what,
        field,
      ]);
    if (isJob(one)) await planAgain(client, one);
  }
}

/** Its time may be another one now. What is overdue still happens. A reminder looks at once what is due by its new hour. */
async function planAgain(pool: Pick<Pool, "query">, one: Job): Promise<void> {
  nextOf(one); // words that are no time change nothing
  const isReminder = "on" in one;
  await pool.query(
    `delete from sawhorse.call where name = $1 and status = 'queued' and due > now() and key ~ '^(at${isReminder ? "|once" : ""}) '`,
    [one.name],
  );
  const due = new Date();
  const own = { name: one.name, input: null, who: null, due };
  if (isReminder) await note(pool, { ...own, key: `at ${due.toISOString()}` });
  await plan(pool, one);
}

/** Gives what to do now and then: it moves the jobs whose schedule says something else than before. */
export function followJobs(pool: Pool, all: readonly object[]): () => Promise<void> {
  const jobs = all.filter((one): one is Job => "schedule" in one);
  const said = new Map(jobs.map((one) => [one, one.schedule]));
  return async () => {
    for (const [one, before] of said) {
      if (one.schedule === before) continue;
      said.set(one, one.schedule);
      await planAgain(pool, one);
    }
  };
}
