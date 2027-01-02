import type { Limit } from "./action.ts";
import { SawhorseError } from "./error.ts";
import { aside, sql } from "./save.ts";

const UNITS = ["minute", "hour", "day"];

/** How many times, and in which time. */
function read(limit: Limit): [times: number, unit: string] {
  const [times, unit = ""] = limit.split(" per ");
  if (Number(times) > 0 && UNITS.includes(unit)) return [Number(times), `1 ${unit}`];
  throw new SawhorseError(
    "not_configured",
    `"${limit}" is no limit. Write "20 per hour", "5 per minute" or "100 per day".`,
  );
}

/** One more time. Too often is an error that says so. */
export async function count(
  limit: Limit,
  ask: (unit: string) => Promise<{ times: number }[]>,
): Promise<void> {
  const [times, unit] = read(limit);
  const [now] = await ask(unit);
  if (now!.times > times)
    throw new SawhorseError("limit_reached", `No more than ${limit}. Try again later.`);
}

/** An action that goes on after a pause, or is tried again, counts once. */
const ONCE = `select case when sawhorse.use($1, '1 day') > 1 then 0 else sawhorse.use($2, $3::interval) end as times`;

// Once for each call, whatever becomes of it. For what isn't one person and one action: a phone number, a customer.
/** Refuses what is too often: `await ensureLimit(phone, "3 per hour")` */
export const ensureLimit = (what: string, limit: Limit): Promise<void> =>
  count(limit, (unit) =>
    aside("ensureLimit", (call) => [ONCE, [`call ${call}/${what}`, `own/${what}`, unit]]),
  );

// Until this one ends, in every program of the project. For a sum that two at once would get wrong.
/** One after the other for the same name: `await lock(trip)` */
export const lock = async (name: string): Promise<void> =>
  void (await sql("select pg_advisory_xact_lock(hashtextextended($1, 77))", [name]));
