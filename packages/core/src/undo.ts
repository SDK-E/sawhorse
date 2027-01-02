import { SawhorseError } from "./error.ts";
import { sql } from "./save.ts";

/**
 * Forgets persons and all they said.
 *
 * That something happened stays. What has to be kept gets another owner first. Works inside `execute`, for oneself. For somebody else: an admin, or inside `asProject`.
 */
export async function forget(who: string | readonly string[]): Promise<void> {
  const [row] = await sql<{ yes: boolean }>("select sawhorse.forget($1) as yes", [[who].flat()]);
  if (!row?.yes)
    throw new SawhorseError("forbidden", "Only they themselves or an admin may ask for that.");
}

/**
 * Takes back all that a call changed. Gives how many.
 *
 * Works inside `execute`. An admin, and code inside `asProject`, may do it for anybody's. What went to another company stays there.
 */
export async function undo(call: string): Promise<number> {
  try {
    const [row] = await sql<{ n: number | null }>("select sawhorse.take_back($1) as n", [call]);
    if (row?.n != null) return row.n;
  } catch (error) {
    const [why, what] = (error as Error).message.split(": ");
    if (why === "no_history")
      throw new SawhorseError(
        "conflict",
        `This can't be taken back: ${what} keeps no history. Nothing was changed.`,
      );
    if (why === "changed_since")
      throw new SawhorseError(
        "conflict",
        "Somebody changed the same since. Nothing was taken back.",
      );
    throw error;
  }
  throw new SawhorseError("not_found", `There is no call ${call} of this person.`);
}
