import { asProject, job, sql, type Action, type Machine, type Model } from "@sdk-e/sawhorse-core";
import { mustBeGone } from "./store.ts";
import { smallOf } from "./small.ts";
import { theStore } from "./storage.ts";
import { WIDTHS } from "./widths.ts";

type Fields = Pick<Model, "name" | "fields">;
/** For each field that leads to a file: a record that this person may read, with this file in it. */
const usesOf = (models: readonly Fields[]): string[] =>
  models.flatMap(({ name, fields }) =>
    fields
      .filter(({ link }) => link === "stored-file")
      .map((one) => `select from "${name.replaceAll("-", "_")}" r where r."${one.name}" = f.id`),
  );
const anyOf = (uses: readonly string[]): string =>
  uses.map((one) => `exists (${one})`).join(" or ") || "false";

/**
 * Whoever may read a record may have its files: PostgreSQL itself says so, by the rules of that model.
 * The list of contents has no owner, so what a forgotten person left behind is still found and removed.
 */
export async function guard(machine: Machine, models: readonly Fields[]): Promise<void> {
  // One question at a time, in a function with the rights of whoever asks: written into the policy itself, PostgreSQL would plan the rules of all these models for every single file.
  const may = usesOf(models).map((use) => `if exists (${use}) then return true; end if;`);
  await machine.rows(`do $do$ begin
    perform pg_advisory_xact_lock(hashtext('sawhorse.content'));
    create table if not exists sawhorse.content (id text primary key, keep boolean not null, unused timestamptz, taker text, taken timestamptz);
    create or replace function sawhorse.with_record(text) returns boolean language plpgsql stable set search_path from current as $$ begin ${may.join(" ").replaceAll("f.id", "$1")} return false; end $$;
    if not exists (select from pg_policy where polname = 'with a record') then
      create or replace function sawhorse.came() returns trigger language plpgsql security definer set search_path = pg_catalog as $$ begin
        insert into sawhorse.content (id, keep) values (new.id, new.type is not null) on conflict do nothing; return null; end $$;
      revoke execute on function sawhorse.came() from public;
      create or replace trigger came after insert on stored_file for each row execute function sawhorse.came();
      drop policy if exists "with its record" on stored_file;
      create policy "with a record" on stored_file for select using (sawhorse.with_record(id));
    end if;
    perform sawhorse.let('execute on function sawhorse.with_record(text)');
  end $do$`);
}

/** Since when nothing needs a content. What the project put there stays, until a record had it. */
const markOf = (uses: string): string => `
  update sawhorse.content c set keep = c.keep and not s.used,
    unused = case when s.used or c.keep and s.there then null else coalesce(c.unused, now()) end
  from (select o.id, f.id is not null as there, ${uses} as used from sawhorse.content o left join stored_file f using (id)) s
  where s.id = c.id and (c.keep and s.used or (c.unused is null) <> (s.used or c.keep and s.there))`;
const OVER = "unused < now() - interval '30 days'";
const LATE = `select array_agg(id) as ids from sawhorse.content where ${OVER}`;
/** Contents without a record: long over, or nothing in the history can bring them back, as after \`forget\`. */
const LOST = `select id from sawhorse.content c where not exists (select from stored_file f where f.id = c.id)
  and unused is not null and (${OVER} or not exists (select from sawhorse.change h
    where h.model = 'stored_file' and h.record = c.id and h.before is not null))`;

/** Clears away what nobody needs any more. */
export const tidyOf = (machine: Machine, models: () => readonly Fields[]): Action =>
  job({
    name: "tidy-files",
    description: "Removes files that nothing needs any more, and those of forgotten persons.",
    schedule: "every day at 3:30",
    async execute() {
      await machine.rows(markOf(anyOf(usesOf(models()))));
      for (const { id } of await machine.rows<{ id: string }>(LOST)) {
        const store = await theStore();
        await store.remove(id).catch(mustBeGone);
        for (const width of WIDTHS) await store.drop(smallOf(id, width));
        await machine.rows("delete from sawhorse.content where id = $1", [id]);
      }
      const [late] = await machine.rows<{ ids: string[] | null }>(LATE);
      await asProject(() => sql("delete from stored_file where id = any ($1)", [late!.ids]));
    },
  });
