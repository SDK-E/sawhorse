import type { Hono } from "hono";
import { notify, type Action } from "sawhorse";
import type { Asks } from "./admin.ts";
import { titled, type Here } from "./looker.ts";

/**
 * What runs by itself and ended is looked at in the same transaction, so no fault is forgotten and none is told twice.
 *
 * A job is told where it went another way than the time before: that it fails, and that it works again. A time that was
 * left out, because the one before was still at work, says nothing. Of the others the last to end counts.
 * The rest begins for something that happened, and the next may go well while this one is lost: the same error is told
 * once, until it stayed away for 7 days. What a person stopped or refused is no fault.
 */
const hearing = (
  names: string[],
) => `select pg_advisory_xact_lock(7296); create schema if not exists admin;
create or replace function admin.ended() returns trigger language plpgsql security definer set search_path = pg_catalog as $$
declare before text; once text := new.id; begin
  if not new.name = any ('{${names.join()}}') or new.output->>'code' = 'stopped' or new.trouble like '%person said no%' then return null; end if;
  if new.key like 'at %' then
    if exists (select from sawhorse.call where name = new.name and status = 'running' and parent is null and id < new.id) then return null; end if;
    select status into before from (select status, ended from sawhorse.every_call where name = new.name and key like 'at %'
      and id <> new.id and status in ('done', 'failed') order by key desc limit 50) lately order by ended desc limit 1;
    if new.status = coalesce(before, 'done') then return null; end if;
  else
    if new.status = 'done' or exists (select from sawhorse.every_call where name = new.name and id <> new.id and status = 'failed'
      and output->>'code' is not distinct from new.output->>'code' and ended > now() - interval '7 days') then return null; end if;
    once := concat_ws(' ', new.name, new.output->>'code', current_date); -- two may fail at the same moment
  end if;
  perform sawhorse.note('admin-tell-fault', once, jsonb_build_object('id', new.id::text), null); return null; end $$;
create or replace trigger ended after update of status on sawhorse.call for each row
  when (new.status in ('done', 'failed') and old.status <> new.status and new.parent is null) execute function admin.ended();`;

/** How each job stands. Late: its time is over by five minutes and nobody began it, or no time is set. */
const JOBS = `select one as id, last.id::text as call, last.status, last.code, good.ended as good, next.due as next,
    now.id is not null as working, now.id is null and coalesce(next.due < now() - interval '5 minutes', true) as late
  from unnest($1::text[]) one
  left join lateral (select id, key from sawhorse.call where name = one and key like 'at %' and status = 'running' limit 1) now on true
  left join lateral (select min(due) as due from sawhorse.call where name = one and key like 'at %' and status = 'queued') next on true
  left join lateral (select id, status, output->>'code' as code from sawhorse.every_call where name = one and key like 'at %'
    and status in ('done', 'failed') and key < coalesce(now.key, 'b') order by key desc limit 1) last on true
  left join lateral (select ended from sawhorse.every_call where name = one and key like 'at %'
    and status = 'done' and key < coalesce(now.key, 'b') order by key desc limit 1) good on true
  order by late desc, last.status = 'failed' desc nulls last, one`;

const BY_ITSELF = ["job", "listener", "webhook", "workflow"];
/** From now on the database tells of what fails by itself. Asked once all there is in the project is known. */
export const hearFaults = ({ machine, things }: Here): Promise<unknown> => {
  const all = things().filter(({ kind }) => BY_ITSELF.includes(kind));
  return machine.rows(hearing(all.map(({ name }) => name)));
};

/** Tells whoever runs the project that something fails, and of a job that it works again. */
export function tellingOf({ machine }: Here, roles: readonly string[]): Action {
  const execute = async ({ id }: { id: string }) => {
    const { name, key, status, output } = (await machine.get(id))!;
    const code = (output as { code?: string } | null)?.code ?? "unexpected";
    const again = key.startsWith("at ")
      ? "once it works"
      : "if it comes back after 7 days without it";
    const [title, text] =
      status === "failed"
        ? [`${titled(name)} fails`, `Error: ${code}. You hear of it again ${again}.`]
        : [`${titled(name)} works again`, "It ran to its end."];
    for (const role of roles)
      await notify(
        { role },
        { title, text, url: `/admin/calls/${id}`, kind: "faults", about: name },
      );
  };
  return { kind: "message", name: "admin-tell-fault", retries: 3, execute } as Action;
}

/** All jobs, with when each last ran to its end and whether it is late. */
export const addJobs = (app: Hono<Asks>, { machine, things }: Here): void =>
  void app.get("/api/admin/jobs", async ({ json }) => {
    const jobs = things().filter(({ kind }) => kind === "job");
    const when = new Map(
      jobs.map(({ name, made }) => [name, (made as { schedule?: string }).schedule]),
    );
    const rows = await machine.rows<{ id: string }>(JOBS, [[...when.keys()]]);
    return json(rows.map((row) => ({ ...row, title: titled(row.id), schedule: when.get(row.id) })));
  });
