import type { Hono } from "hono";
import { action, SawhorseError, undo, z, type Action } from "sawhorse";
import type { AdminOptions, Asks } from "./admin.ts";
import { told, type Here } from "./looker.ts";

/**
 * What stands in a list of calls. What went in, what came out and the text of an error stay with whoever asked:
 * texts often carry a name or an address. Of others one sees the code of the error.
 */
const LINE = `id::text as id, name, who, agent, status, tries, at, ended,
  case when who = $1 then trouble end as trouble,
  case when status = 'failed' then coalesce(output->>'code', 'unexpected') end as code`;

/** The newest calls: those that aren't over, those of one name, or all. */
const CALLS = `select ${LINE} from sawhorse.every_call where parent is null
  and (not $2::boolean or status not in ('done', 'failed')) and ($3::text is null or name = $3)
  order by every_call.id desc limit $4`;
/** What failed in 7 days. The same error of the same action is one line with how often it was: the last of them. */
const FAILED = `select ${LINE}, times from (
    select *, row_number() over same as nth, count(*) over (partition by name, output->>'code')::int as times
    from sawhorse.every_call where parent is null and status = 'failed' and at > now() - interval '7 days'
    window same as (partition by name, output->>'code' order by id desc)) one
  where nth = 1 order by one.id desc limit 50`;

/** One call with all it called. */
const TREE = `with recursive tree as (select * from sawhorse.every_call where id = $2
    union all select k.* from sawhorse.every_call k join tree t on k.parent = t.id)
  select ${LINE}, who is not distinct from $1 as mine,
    case when who = $1 then input end as input, case when who = $1 then output end as output
  from tree order by tree.id limit 500`;
const CHANGED = `select id::text as id, replace(model, '_', '-') as model, record, before is null as made
  from sawhorse.every_change where call = any($1::bigint[]) order by every_change.id limit 200`;

/** What each agent did in 30 days. Tokens are counted at each thought, so also when it failed later. */
const AGENTS = `select one as name, a.output->>'model' as model, count(a.id)::int as runs,
    count(a.id) filter (where a.status = 'failed')::int as failed,
    coalesce(sum(t.read), 0)::float as read, coalesce(sum(t.written), 0)::float as written
  from unnest($1::text[]) one
  left join sawhorse.every_call a on a.name = one and a.at > now() - interval '30 days'
  left join lateral (
    select sum((output->>'read')::float) as read, sum((output->>'written')::float) as written
    from sawhorse.every_call where parent = a.id and name like one || ':thought %') t on true
  group by 1, 2 order by 1, 2`;

const READ = "admin-read-error";
/** What these pages can do beyond reading. Each stands in the history as anything else. */
export function actionsOf(roles: readonly string[], readErrors = false): Action[] {
  const inputSchema = z.object({ call: z.string() });
  const takeBack = action({
    name: "admin-take-back",
    description: "Takes back all that a call changed",
    roles,
    inputSchema,
    execute: ({ call }) => undo(call),
  });
  const read = action({
    name: READ,
    description: "Writes down that somebody read why a call of another person failed",
    roles,
    inputSchema,
    execute: () => undefined,
  });
  return readErrors ? [takeBack, read] : [takeBack];
}

/** What happened, what waits, what failed, and what agents used. */
export function addCalls(app: Hono<Asks>, here: Here, { prices = {} }: AdminOptions): void {
  const { machine, things } = here;
  app.get("/api/admin/calls", async ({ json, req, var: { looker } }) => {
    const { state = "", name = null, limit = 50 } = req.query();
    if (state === "failed") return json(await told(here, looker, FAILED, [looker.who]));
    const values = [looker.who, state === "open", name, Math.min(Number(limit) || 50, 500)];
    return json(await told(here, looker, CALLS, values));
  });
  app.get("/api/admin/calls/:id{[0-9]{1,18}}", async ({ json, req, var: { looker } }) => {
    const calls = await told(here, looker, TREE, [looker.who, req.param("id")]);
    if (calls.length === 0) throw new SawhorseError("not_found", "There is no such call.");
    const changes = await machine.rows(CHANGED, [calls.map(({ id }) => id)]);
    return json({ calls, changes });
  });
  app.post("/api/admin/errors/:id{[0-9]{1,18}}", async ({ json, req, var: { looker } }) => {
    const read = things().find(({ name }) => name === READ)?.made as Action | undefined;
    if (!read) throw new SawhorseError("forbidden", "Put readErrors: true into admin() first.");
    const call = req.param("id");
    await machine.settled((await machine.start(read, { call }, looker)).id);
    return json({ trouble: (await machine.get(call))?.trouble });
  });
  app.get("/api/admin/agents", async ({ json }) => {
    const agents = things().filter(({ kind }) => kind === "agent");
    const rows = await machine.rows<Used>(AGENTS, [agents.map(({ name }) => name)]);
    const costOf = ({ model, read, written }: Used) => {
      const price = prices[model ?? ""];
      return price && (read * price.read + written * price.written) / 1e6;
    };
    return json(rows.map((row) => ({ ...row, id: row.name + row.model, cost: costOf(row) })));
  });
}
type Used = { name: string; model: string | null; read: number; written: number };
