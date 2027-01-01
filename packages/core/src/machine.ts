import { randomUUID } from "node:crypto";
import { checked, type Action } from "./action.ts";
import { note, type Call } from "./call.ts";
import { again, openDatabase, prepare, type Database } from "./database.ts";
import { Ear } from "./ear.ts";
import { SawhorseError } from "./error.ts";
import { keepPool } from "./part.ts";
import { forbidden, isAgent, withRoles } from "./rights.ts";
import { looking, Save } from "./save.ts";
import { followJobs } from "./happens.ts";
import { indexing } from "./indexes.ts";
import { applyAll, type Described } from "./shape.ts";
import { work } from "./work.ts";

export interface MachineOptions {
  /** `postgres://…`, or `file:` and a folder for one that runs inside the process. */
  database: string;
  /** All that can be done, by name. Asked each time, so it may change while the program runs. */
  find: (name: string) => Action | undefined;
  /** How many calls at the same time in this program. What nobody waits for gets half of them at most, unless this program does only that. */
  size?: number;
  /** For how long another program may be silent before its calls go on here, while its connection stands: a heavy job lets it say nothing. In milliseconds. */
  patience?: number;
  /** For how long one question to the database may take, when a page asks it or an action that somebody began, in milliseconds. Jobs, workflows and what the project itself reads take as long as they need. Left out: 15 seconds. */
  longest?: number | undefined;
  /** `"pages"`: does only what somebody waits for. `"work"`: only jobs, listeners, webhooks and workflows, with what they call and start. Left out: all. */
  only?: "pages" | "work" | undefined;
  /** For how long it is remembered what happened: `"2 years"`. After that nobody can look it up or undo it. Left out: for ever. */
  keep?: string | undefined;
  /** What somebody reads when an error comes that nobody threw for them. Left out: its own words. */
  say?: (error: unknown, call: Call) => string;
}

/** Who asks: a person, or an agent in that person's name. */
export interface Asker {
  /** `"ana"`, `"ana@acme"` in an organization, `"guest:…"`, or null: the project itself. */
  who: string | null;
  agent?: string | undefined;
  /** The address of a guest: a new cookie doesn't make a new person for a `limit`. */
  from?: string | undefined;
}
export interface StartOptions extends Asker {
  /** The same key starts it once. */
  key?: string;
  due?: Date;
}

/** Runs what is written down, in this program and in any number of others. */
export interface Machine {
  start(action: Action, input: unknown, options: StartOptions): Promise<Call>;
  /** The call once it is done, has failed or waits for a person. */
  settled(id: string): Promise<Call>;
  get(id: string): Promise<Call | undefined>;
  /** The newest first. Without `who`: everybody's. */
  list(options?: { who?: string; limit?: number }): Promise<Call[]>;
  /** A call with all it called, in the order they began. */
  tree(id: string): Promise<Call[]>;
  /** The questions this person may answer: their own, and those for a role they have. */
  waiting(by: Asker): Promise<Call[]>;
  /** False when it isn't theirs to answer, or nobody waits for it any more. An agent never answers. */
  answer(id: string, yes: boolean, by: Asker): Promise<boolean>;
  /** Ends a call of this person, and all it began. Also when it is at work. False: it isn't theirs, or it had ended. */
  stop(id: string, by: Asker): Promise<boolean>;
  /** Says something more to a call of this person that isn't done: an agent reads it before its next thought. False: too late. */
  steer(id: string, message: string, by: Asker): Promise<boolean>;
  /** A guest signed in: what they did and own is that person's from now on. */
  become(guest: string, person: string): Promise<void>;
  /** All the project is made of: brings the tables of models up to date, and says when jobs are due and what is listened for. What could lose something is refused, and with `careful` also what `changes` throws away or turns into something else. */
  apply(made: readonly (Action | Described)[], careful?: boolean): Promise<void>;
  /** Reads models as this person, without writing down a call. */
  read<T>(by: Asker, work: () => Promise<T>): Promise<T>;
  /** News of a model (`model:` and its name): that something in it changed. News of a call: that it moved (`undefined`), or what it tells. Gives back how to stop listening. */
  listen(id: string, hear: (news: unknown) => void): () => void;
  /** Whether a record of this model may have been changed since then, in milliseconds. It asks nobody: this program hears of every change. */
  mayHaveChanged(model: string, since: number): boolean;
  /** For the packages of the framework: rows of the machine's own tables. */
  rows<R>(text: string, values?: unknown[]): Promise<R[]>;
  /** Begins to work. Gives back how to stop: what is not finished goes on in another program or after the next start. */
  work(): () => Promise<void>;
  close(): Promise<void>;
}

const ownWords = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** Opens the table of calls. `work()` starts it. */
export async function createMachine(options: MachineOptions): Promise<Machine> {
  const { find, size = 20, patience = 300_000, longest = 15_000, only, keep } = options;
  const { say = ownWords } = options;
  const database = openDatabase(options.database);
  const { pool, inside } = database;
  await prepare(database);
  // Nobody else can be at work in a database inside this process: what is left there was ours.
  if (inside) await pool.query("delete from sawhorse.worker");
  const news = new Ear(pool);
  const rows = async <R>(text: string, values: unknown[] = []) =>
    (await again(() => pool.query(text, values))).rows as R[];
  const workers = new Set<() => Promise<void>>();
  const { apply, end, ...shared } = sharing(database, only);

  return keepPool(
    {
      rows,
      get: (id) => get(rows, id),
      ...hearing(news),
      read: reading(pool, longest),
      apply,
      ...starting(pool, rows),
      settled: (id) => settled(rows, news, id),
      list: ({ who, limit = 50 } = {}) =>
        rows(
          "select * from sawhorse.every_call where parent is null and ($1::text is null or who = $1) order by id desc limit $2",
          [who ?? null, limit],
        ),
      tree: (id) => rows(`${TREE} select * from tree order by id`, [id]),
      ...asking(rows),
      work() {
        const stop = work({ find, size, patience, longest, say, keep, pool, news, ...shared });
        workers.add(stop);
        return stop;
      },
      async close() {
        for (const stop of workers) await stop();
        news.close();
        end();
        await pool.end();
      },
    },
    pool,
  );
}

/** The project itself may take as long as it needs. */
const reading =
  (pool: Database["pool"], longest: number): Machine["read"] =>
  ({ who, agent = null }, look) => {
    const most = who === null ? undefined : longest;
    return looking(new Save(pool, { id: null, who, agent }, !isAgent(agent), most), look);
  };

/** In the database a name has `_` where the project has `-`. */
const hearing = (news: Ear): Pick<Machine, "listen" | "mayHaveChanged"> => ({
  listen: (id, hear) => news.listen(id.replaceAll("-", "_"), hear),
  mayHaveChanged: (model, since) =>
    news.mayHaveChanged(`model:${model.replaceAll("-", "_")}`, since),
});
/** What nobody waits for. */
const BY_ITSELF = new Set(["job", "listener", "webhook", "workflow"]);

const starting = (pool: Database["pool"], rows: Machine["rows"]): Pick<Machine, "start"> => ({
  async start(action, input, { who, agent, from, key = randomUUID(), due }) {
    const given = await checked(action, input);
    if (action.roles) await mustBeAllowed(rows, action, { who, agent });
    if (action.limit) await count(rows, action.name, action.limit, from ?? who ?? "");
    const ahead = !due && !BY_ITSELF.has(action.kind);
    return note(pool, { name: action.name, key, input: given, who, agent, due, ahead });
  },
});

/** Which calls are for this program. What it applies says what there is. */
function sharing({ pool, inside }: Database, only: MachineOptions["only"]) {
  const { keep, end } = indexing(pool, inside);
  let apart: string[] | null = null;
  let follow: ReturnType<typeof followJobs> | undefined;
  const apply: Machine["apply"] = async (made, careful) => {
    const kinds = made.filter((one) => "kind" in one && BY_ITSELF.has(one.kind));
    if (only) apart = kinds.map(({ name }) => name);
    follow = followJobs(pool, made);
    await applyAll(pool, made, careful);
    await keep(made.filter((one): one is Described => "fields" in one));
  };
  const share = () => [apart, only === "work"] as const;
  return { apply, end, follow: async () => follow?.(), share };
}

/** What persons do with what waits for them. */
const asking = (
  rows: Machine["rows"],
): Pick<Machine, "waiting" | "answer" | "stop" | "steer" | "become"> => ({
  waiting: async ({ who, agent }) =>
    agent ? [] : rows("select * from sawhorse.asked($1) order by id", [who]),
  async answer(id, yes, { who, agent }) {
    if (agent) return false;
    const text = "select sawhorse.answer(id, $2, $3) as yes from sawhorse.asked($3) where id = $1";
    return (await rows<{ yes: boolean }>(text, [id, yes, who]))[0]?.yes === true;
  },
  stop: async (id, { who }) => said(rows, "sawhorse.stop(id, 'Stopped.')", id, who),
  steer: async (id, message, { who }) =>
    said(rows, "sawhorse.steer(id, $3)", id, who, JSON.stringify(message)),
  async become(guest, person) {
    await rows("select sawhorse.become($1, $2)", [guest, person]);
  },
});

/** Does it to a call of this person. The project may do it to every call. */
async function said(rows: Machine["rows"], what: string, ...given: unknown[]): Promise<boolean> {
  const text = `select ${what} as yes from sawhorse.call where id = $1 and ($2::text is null or who = $2)`;
  return (await rows<{ yes: boolean }>(text, given))[0]?.yes === true;
}

/** Told at once, and looked at again when it runs. */
async function mustBeAllowed(rows: Machine["rows"], action: Action, by: Asker): Promise<void> {
  const no = forbidden(await withRoles(rows, by), action);
  if (no) throw new SawhorseError(no === "Sign in first." ? "unauthenticated" : "forbidden", no);
}

/** One more time. Too often is an error that says so. */
async function count(rows: Machine["rows"], name: string, limit: string, by: string) {
  const [times, unit] = limit.split(" per ");
  const text = "select sawhorse.use($1, $2::interval) as times";
  const [now] = await rows<{ times: number }>(text, [`${name}/${by}`, `1 ${unit}`]);
  if (now!.times > Number(times))
    throw new SawhorseError("limit_reached", `No more than ${limit}. Try again later.`);
}

const TREE = `with recursive tree as (select * from sawhorse.every_call where id = $1
  union all select k.* from sawhorse.every_call k join tree t on k.parent = t.id)`;

/** Whether a person is asked somewhere below. A call also waits for calls that are still at work. */
const asks = async (rows: Machine["rows"], id: string): Promise<boolean> =>
  (
    await rows(
      `${TREE} select 1 from tree where (status = 'waiting' and name like '%:%') and not exists (select from tree where status in ('queued', 'running')) limit 1`,
      [id],
    )
  ).length > 0;

const get = async (rows: Machine["rows"], id: string): Promise<Call | undefined> =>
  (await rows<Call>("select * from sawhorse.every_call where id = $1", [id]))[0];

async function settled(rows: Machine["rows"], news: Ear, id: string): Promise<Call> {
  for (;;) {
    const moved = news.next(id);
    const call = await get(rows, id);
    if (!call) throw new SawhorseError("not_found", `There is no call ${id}.`);
    if (call.status === "done" || call.status === "failed") return call;
    if (call.status === "waiting" && (await asks(rows, id))) return call;
    await moved;
  }
}
