import { setTimeout as wait } from "node:timers/promises";
import {
  action,
  SawhorseError,
  type Action,
  type Call,
  type Context,
  type Machine,
} from "@sdk-e/sawhorse-core";
import type { People } from "@sdk-e/sawhorse-people";
import type { Thing } from "../find.ts";

/** The project that runs in this program, for its tests, its sample data and the console. */
export interface Stage extends Pick<People, "whoAsks"> {
  machine: Machine;
  things: () => readonly Thing[];
  /** All its addresses. */
  answer: (request: Request) => Response | Promise<Response>;
  /** True for a database in memory: only there `travel` may move the clock. */
  passing?: boolean;
  /** How long something may be at work, in milliseconds. Left out: 20 seconds. */
  patience?: number | undefined;
  /** The last code that was mailed to this address. */
  codeFor: (email: string) => string | undefined;
}
let begin: (() => Promise<Stage>) | undefined;
/** Sets how the project is opened. That happens once, when something needs it. */
export const setStage = (open: () => Promise<Stage>): void => {
  let opened: Promise<Stage> | undefined;
  begin = () => (opened ??= open());
};
export function stage(): Promise<Stage> {
  if (begin) return begin();
  throw new SawhorseError(
    "not_configured",
    "This works in tests, in src/seed.ts and in the console: sawhorse docs tests.",
  );
}

type Work<O = unknown> = (context: Context) => Promise<O> | O;
const works: Work[] = [];
/** Lets a test, the seed or the console run plain code as a person, as if it were an action. */
export const FREE: Action = action({
  name: "free-code",
  execute: ({ at }: { at: number }, context) => works[at]!(context),
});

const SOON = `select name from sawhorse.call where (name <> 'free-code' or id = $1)
  and (status = 'running' or status = 'queued' and due < now() + interval '5 seconds') limit 1`;
const FAILED =
  "select id::text, name, trouble from sawhorse.call where status = 'failed' and parent is null";
const told = new Set<string | null>();
/** Prints the jobs and workflows that failed in the background, because their errors are thrown nowhere. */
async function tellFailed({ rows }: Machine, id: string | null): Promise<void> {
  told.add(id);
  for (const one of await rows<{ id: string; name: string; trouble: string }>(FAILED)) {
    if (told.has(one.id) || one.name === FREE.name) continue;
    told.add(one.id);
    console.error(`  ✗ ${one.name} failed: ${one.trouble}`);
  }
}

/** Waits until nothing runs and nothing is about to: also what a change led to, and what is tried again. It doesn't wait for other plain code, which may be waiting for this. */
export async function quiet(
  { machine, patience = 20_000 }: Stage,
  id: string | null = null,
): Promise<void> {
  const late = performance.now() + patience;
  for (;;) {
    const [one] = await machine.rows<{ name: string }>(SOON, [id]);
    if (!one) return tellFailed(machine, id);
    if (performance.now() > late)
      throw new SawhorseError(
        "limit_reached",
        `"${one.name}" is still at work after ${patience / 1000} seconds.`,
      );
    await wait(5);
  }
}

type By = { who: string | null; agent?: string | undefined };
/** An action with its input, or code that works with the models. */
export type What<I, O> = Action<I, O> | Work<O>;

/** Starts something as a person and waits until all is quiet. Then it is done, or waits for somebody. */
export async function begun(by: By, what: What<any, any>, input: unknown = {}): Promise<Call> {
  const here = await stage();
  const [made, given] =
    typeof what === "function" ? [FREE, { at: works.push(what) - 1 }] : [what, input];
  const { id } = await here.machine.start(made, given, by);
  await quiet(here, id);
  return (await here.machine.get(id))!;
}

/** Runs something as a person and gives its result. Throws when it failed. */
export async function did<O>(by: By, what: What<any, O>, input?: unknown): Promise<O> {
  const { status, output, trouble, name } = await begun(by, what, input);
  if (status === "done") return output as O;
  if (status === "failed") {
    const { code = "unexpected", ...more } = (output ?? {}) as { code?: "unexpected" };
    throw new SawhorseError(code, trouble ?? "It failed.", more);
  }
  const until = status === "waiting" ? "somebody" : "a later time";
  throw new SawhorseError(
    "conflict",
    `${name === FREE.name ? "This" : name} isn't done: it waits for ${until}. Begin it with start(…), and then answer(…) or travel(…).`,
  );
}
