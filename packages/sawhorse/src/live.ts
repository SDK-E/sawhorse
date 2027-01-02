import { createMachine, SawhorseError } from "@sdk-e/sawhorse-core";
import { doable } from "@sdk-e/sawhorse-core/http";
import { formatDateTime } from "@sdk-e/sawhorse-helpers";
import type { Thing } from "./find.ts";

/** What one asks a live project. Each thing once, however often it waits: 400 reminders are one line. What a person was refused, such as a time that is taken, went as it should. */
const ASKED = {
  "What comes next": `select min(due) as at, name || case when count(*) > 1 then ' and ' || count(*) - 1 || ' more' else '' end as says from sawhorse.call where status = 'queued' group by name order by 1 limit 40`,
  "What went wrong in the last 7 days": `select ended as at, name || ': ' || trouble || ' (call ' || id || ')' as says from sawhorse.call where status = 'failed' and parent is null and ended > now() - interval '7 days' and (who is null or coalesce((output->>'status')::int, 500) >= 500) order by ended desc limit 20`,
};

/** What somebody typed for an action. */
export function jsonOf(input: string): unknown {
  try {
    return JSON.parse(input);
  } catch {
    throw new SawhorseError("invalid_input", `The input is JSON: '{"count": 2}', not ${input}.`);
  }
}

/**
 * `node server.js live`: what the project does next by itself, and what went wrong.
 * `node server.js live run <name> '<json>'`: does one thing now. The program that runs there does it, this one waits for what comes out.
 */
export async function live(
  database = "",
  things: Thing[],
  zone: string,
  [what, name = "", input = "{}"]: string[],
): Promise<number> {
  if (!database.startsWith("postgres"))
    throw new SawhorseError("not_configured", "Only with a PostgreSQL can a second program look.");
  const find = (one: string) => doable(things, one);
  const at = (time: Date) =>
    formatDateTime(time.toISOString(), "medium", { language: "en-GB", zone });
  const machine = await createMachine({ database, only: "pages", find });
  try {
    if (what === "run") {
      const action = find(name);
      if (!action) throw new SawhorseError("not_found", `There is nothing called ${name} there.`);
      const { id } = await machine.start(action, jsonOf(input), { who: null });
      console.log(`  ${name} has begun there, as the project itself. Waiting for it…`);
      const { trouble, output } = await machine.settled(id);
      console.log(trouble ? `  ✗ ${trouble}` : `  ✓ ${JSON.stringify(output ?? null)}`);
      return trouble ? 1 : 0;
    }
    for (const [title, sql] of Object.entries(ASKED)) {
      const rows = await machine.rows<{ at: Date; says: string }>(sql);
      const lines = rows.map((one) => `${at(one.at)}  ${one.says}`);
      console.log([`\n  ${title}, ${zone}`, ...(lines[0] ? lines : ["Nothing"])].join("\n    "));
    }
    return 0;
  } finally {
    await machine.close();
  }
}
