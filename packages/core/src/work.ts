import type { Action } from "./action.ts";
import type { Call, Taken } from "./call.ts";
import { Running, Lost, Pause, type Around } from "./context.ts";
import { cuts, type Database } from "./database.ts";
import type { Ear } from "./ear.ts";
import type { MachineOptions } from "./machine.ts";
import { SawhorseError } from "./error.ts";
import { performed, type Performed } from "./measures.ts";
import { isAtWork, plan } from "./happens.ts";
import { isBeyond, isWhole, refusal } from "./rights.ts";
import { Save, saving } from "./save.ts";

type Options = Required<Omit<MachineOptions, "database" | "only" | "keep" | "zone">> & {
  keep: string | undefined;
  pool: Database["pool"];
  news: Ear;
  /** Names, and whether those are ours or all others. No names: all are. */
  share: () => readonly [names: string[] | null, mine: boolean];
  /** Moves the jobs whose time changed. */
  follow: () => Promise<void>;
};

/** A program that said nothing for three beats and has no connection any more has died. One that is only silent gets the whole patience: it may be busy. After a restart of PostgreSQL nobody has a connection yet. Should it live after all, its turns are over and it can't write. */
const BURY = `delete from sawhorse.worker where seen < now() - 3 * $1 * interval '1 ms'
  and pg_postmaster_start_time() < now() - 3 * $1 * interval '1 ms' and pg_try_advisory_xact_lock(hashtextextended(id::text, 0))`;

/** Each with what its person is now, and with why somebody was asked before it could begin. */
const TAKE = `select t.*, sawhorse.outside(id) as outside, sawhorse.roles(who, agent) as roles, sawhorse.language_of(who) as language,
  (select substr(k.name, length(t.name) + 2) from sawhorse.call k where k.parent = t.id
    and k.name in (t.name || ':ask', t.name || ':stranger') order by k.id limit 1) as why
  from sawhorse.take($1, $2, $3, $4 * interval '1 ms', 10, $5, $6, $7) t`;
const GONE = `with gone as (delete from sawhorse.call_old where ended < now() - $1::interval returning id)
  delete from sawhorse.change_old where call in (select id from gone)`;
/** Calls that ended a month ago go to a second table, so the first stays small. Those older than `keep` go for good. */
async function tidy({ pool, keep }: Pick<Options, "pool" | "keep">): Promise<void> {
  while ((await pool.query("select sawhorse.tidy() as moved")).rows[0].moved > 0);
  await pool.query("select sawhorse.unkeep()");
  if (keep) await pool.query(GONE, [keep]);
}

/** Does it when it is called, but not again within the hour. */
function hourly(tidyUp: () => Promise<void>): () => void {
  let next = 0;
  return () => {
    if (Date.now() < next) return;
    next = Date.now() + 3_600_000;
    void tidyUp().catch(() => {}); // in an hour again
  };
}

type Held = Map<string, { done: Promise<void>; ahead: boolean; thinks: boolean }>;
/** Places that are free. An agent somebody waits for takes none, up to four times as many as there are: it only waits for its model. */
const free = (held: Held, { size }: Options): number =>
  size - held.size + Math.min([...held.values()].filter((one) => one.thinks).length, size * 4);
/** What may be taken beside what is at work. What nobody waits for leaves half of the places free, or thousands of it would keep everybody waiting. */
function mayTake(held: Held, options: Options): unknown[] {
  const { size, patience, share } = options;
  const [names, mine] = share();
  const behind = [...held.values()].filter(({ ahead }) => !ahead).length;
  const most = names && mine ? size : Math.ceil(size / 2);
  return [[...held.keys()], free(held, options), patience, names, mine, most - behind];
}

/** Takes what is due and runs it, until it is stopped. */
export function work(options: Options): () => Promise<void> {
  const { find, patience, pool, news, follow } = options;
  const beat = Math.min(1000, patience / 4);
  const held: Held = new Map();
  const stopping = new AbortController();
  const { signal } = stopping;
  const around: Around = { ...options, signal, tell: (id, one) => news.tell(id, one) };

  const tidyHourly = hourly(() => tidy(options));
  const take = async (): Promise<number> => {
    await pool.query(BURY, [beat]);
    await follow();
    tidyHourly();
    const { rows } = await pool.query<Taken>(TAKE, [news.me, ...mayTake(held, options)]);
    for (const call of rows) {
      const [mine, deaf] = stoppable(call.id, around, news);
      const { id, parent, name, tries } = call;
      const told: Performed = { id, parent, name, tries, kind: find(name)?.kind };
      const doIt = () => perform(call, find, mine, told);
      const done = performed.tracePromise(doIt, told).finally(() => {
        deaf();
        // It may have been given out again meanwhile, to this same program.
        if (held.get(call.id)?.done === done) held.delete(call.id);
        news.ring();
      });
      held.set(call.id, { done, ahead: call.ahead, thinks: call.ahead && told.kind === "agent" });
    }
    return rows.length;
  };

  const loop = (async () => {
    while (!signal.aborted) {
      const rung = news.rung(beat);
      const taken = await take().catch(() => 0); // the database is away: ask again
      if (taken === 0 || free(held, options) <= 0) await rung;
    }
  })();

  return async () => {
    stopping.abort();
    news.ring();
    await loop;
    // A moment for what is nearly done. The rest is given back at once.
    const moment = new Promise((go) => setTimeout(go, 3000).unref());
    await Promise.race([Promise.all([...held.values()].map(({ done }) => done)), moment]);
    await pool.query("delete from sawhorse.worker where id = $1", [news.me]).catch(() => {});
  };
}

/** Also ends when somebody stops this one call. The second gives up listening for it. */
function stoppable(id: string, around: Around, news: Ear): [Around, () => void] {
  const own = new AbortController();
  const deaf = news.listen(id, (one) => (one as { stopped?: true } | null)?.stopped && own.abort());
  return [{ ...around, signal: AbortSignal.any([around.signal, own.signal]) }, deaf];
}

type Finish = (
  how: string,
  output?: unknown,
  why?: string | null,
  again?: Date | null,
) => Promise<boolean>;

/** Somebody waits for an action they began, so its questions have an end. A job, and all it calls, may take its time. */
function saveFor(call: Call, action: Action | undefined, find: Options["find"], around: Around) {
  const isAwaited = action?.kind === "action" && call.parent === null;
  const most = isAwaited ? around.longest : undefined;
  return new Save(around.pool, call, isWhole(call.agent, find), most);
}

/** What is put down before it runs: when it is due next, and that nothing of it is to be kept. */
async function before(pool: Options["pool"], action: Action, { id, key }: Call): Promise<void> {
  await plan(pool, action, key);
  if (action.secret)
    await pool.query("insert into sawhorse.unkept values ($1) on conflict do nothing", [id]);
}

/** The one road of everything that happens. */
async function perform(
  call: Taken,
  find: Options["find"],
  around: Around,
  told: Performed,
): Promise<void> {
  const action = find(call.name);
  const save = saveFor(call, action, find, around);
  const context = new Running(call, around, save, action?.kind === "agent");
  const finish: Finish = (how, output = null, why = null, again = null) => {
    told.how = how;
    return save.end("select sawhorse.finish($1, $2, $3, $4, $5, $6) as mine", [
      call.id,
      call.turn,
      how,
      JSON.stringify(output ?? null),
      why,
      again,
    ]);
  };
  try {
    if (!action) throw new SawhorseError("not_found", `Nothing here is called ${call.name}.`);
    await before(around.pool, action, call);
    if (await isAtWork(around.pool, call, action)) return void (await finish("done"));
    const no = await refusal(call, action, context, around.pool);
    save.whole ||= isBeyond(call, action);
    if (no) await finish("failed", { code: "forbidden", status: 403 }, no);
    else await finish("done", await saving(save, () => action.execute(call.input, context)));
  } catch (caught) {
    await save.drop();
    // What isn't ended here is given back with the next take: also when the way to the database broke, now or below.
    if (isLost(caught) || around.signal.aborted) return;
    await (
      caught instanceof Pause
        ? around.pool.query("select sawhorse.pause($1, $2, $3, $4)", [
            call.id,
            call.turn,
            call.wake,
            caught.until,
          ])
        : failed(call, action?.retries ?? 0, caught, finish, (error, one) => {
            told.error = error;
            return around.say(error, one);
          })
    ).catch(() => {});
  }
}

/** Somebody else has it now. Or the way to our database ended, and the call did nothing wrong. A company that hangs up is another matter. */
const isLost = (error: any): boolean =>
  error instanceof Lost || cuts.has(error) || /^57P0|not queryable/.test(`${error?.code} ${error}`);

type Say = Around["say"];
function failed(call: Call, retries: number, caught: unknown, finish: Finish, say: Say) {
  const known = SawhorseError.is(caught) ? caught : undefined;
  const { code, status, details } = known ?? {};
  const why = known?.message ?? say(caught, call);
  // Two that waited for each other: PostgreSQL ended one of them, and nothing of it was kept.
  const most = /^40(P01|001)$/.test((caught as { code?: string })?.code ?? "") ? 10 : retries;
  // Nobody waits for it, so nobody would hear why.
  if (known && call.tries > most && !call.ahead) say(known, call);
  if (call.tries > most) return finish("failed", { code, status, details }, why);
  return finish("queued", null, why, new Date(Date.now() + 500 * 2 ** call.tries));
}
