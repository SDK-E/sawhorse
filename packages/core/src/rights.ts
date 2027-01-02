import type { Pool } from "pg";
import type { Action } from "./action.ts";
import type { Taken } from "./call.ts";
import type { Running } from "./context.ts";
import type { Machine } from "./machine.ts";

export type Asker = Pick<Taken, "who" | "agent" | "roles">;
/** Who asks, with the roles they have now. */
export async function withRoles(
  rows: Machine["rows"],
  { who, agent = null }: Pick<Asker, "who"> & { agent?: string | null | undefined },
): Promise<Asker> {
  const text = "select sawhorse.roles($1, $2) as roles";
  return { who, agent, roles: (await rows<{ roles: string[] }>(text, [who, agent]))[0]!.roles };
}
/** What everybody is, and so an agent as well. */
const COMMON = ["guest", "user", "project"];

/** Why this person may not do it at all. */
export function forbidden({ who, roles }: Asker, action: Action): string | undefined {
  if (roles.length === 0) return `Whoever asked for ${action.name} has no access any more.`;
  const { by } = action;
  if (by)
    return who?.startsWith(`record:${by.name}:`) ? undefined : `Only a key of a ${by.name} may.`;
  if (who === null || !action.roles || action.roles.some((role) => roles.includes(role)))
    return undefined;
  if (action.roles.includes("user")) return "Sign in first.";
  return `Only somebody with the role ${action.roles.join(" or ")} may do this.`;
}

/** Something that decides for itself in a person's name. The key of a program isn't: its person named what it may do. */
export const isAgent = (agent: string | null): boolean =>
  agent !== null && !/^key:[^>]*$/.test(agent);

/** Whether it sees and changes all that its person may: an agent only when each one on the way was given that. */
export const isWhole = (
  agent: string | null,
  find: (name: string) => Action | undefined,
): boolean => !isAgent(agent) || agent!.split(">").every((name) => find(name)?.asPerson);

/** Whether an agent asks for something grave, or for more than everybody may. Its person has the right, and is asked. */
export const isBeyond = ({ agent, roles }: Asker, action: Action): boolean =>
  isAgent(agent) &&
  (action.fresh ||
    !(action.roles ?? COMMON).some((role) => COMMON.includes(role) && roles.includes(role)));

/** Why it may not run, after a person was asked where one has to be. */
export async function refusal(
  call: Taken,
  action: Action,
  context: Running,
  pool: Pool,
): Promise<string | undefined> {
  const no = forbidden(call, action);
  if (no) return no;
  if (!(await saidYes(call, action, context))) return "A person said no.";
  return action.effect === "send" ? repeated(call, action, context, pool) : undefined;
}

/** Whether every person who has to be asked said yes. */
async function saidYes(call: Taken, action: Action, context: Running): Promise<boolean> {
  const { why, who, input } = call;
  // Whoever began it wanted a person to be asked: that yes is the same person's as a plain one.
  if (why && !(await context.approval(why))) return false;
  const { needsApproval: needs } = action;
  const asked = typeof needs === "function" ? needs(input) : needs;
  if (typeof asked === "string") return context.approval("ask", input, asked);
  if (why || !(asked || isBeyond(call, action))) return true;
  return context.approval("ask", input, who === null ? action.roles?.[0] : undefined);
}

/** Something that leaves isn't repeated in silence: when a program died over it, a person decides. What threw left its words, and `retries` says to go on. */
async function repeated(
  call: Taken,
  { retries }: Action,
  context: Running,
  pool: Pool,
): Promise<string | undefined> {
  const { rows } = await pool.query("select 1 from sawhorse.call where name = $1 and key = $2", [
    `${call.name}:again`,
    call.id,
  ]);
  if (rows.length === 0 && (call.tries < 2 || (retries && call.trouble))) return undefined;
  return (await context.approval("again"))
    ? undefined
    : "It may have happened before the program died, and a person said not to do it again.";
}
