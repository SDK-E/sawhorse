import { asProject, job, sql, type Action, type Machine, type Model } from "@sdk-e/sawhorse-core";
import type { Field } from "@sdk-e/sawhorse-core/part";
import { mustBeGone } from "./store.ts";
import { smallOf } from "./small.ts";
import { theStore } from "./storage.ts";
import { WIDTHS } from "./widths.ts";

type Fields = Pick<Model, "name" | "fields">;
/** What a list or a group holds that has this file in it: one for each place where a file may stand. */
const insidesOf = ({ type, link, fields = [] }: Field): string[] => {
  if (link) return link === "stored-file" ? ["to_jsonb(f.id)"] : [];
  return fields.flatMap((one) =>
    insidesOf(one).map((it) =>
      type === "list" ? `jsonb_build_array(${it})` : `jsonb_build_object('${one.name}', ${it})`,
    ),
  );
};
interface Use {
  table: string;
  column: string;
  /** True of a record with this file in it. */
  has: string;
  isInside: boolean;
}
/** Every field that leads to a file. */
const usesOf = (models: readonly Fields[]): Use[] =>
  models.flatMap(({ name, fields }) =>
    fields.flatMap((one) => {
      const same = { table: `"${name.replaceAll("-", "_")}"`, column: `"${one.name}"` };
      if (one.link === "stored-file")
        return { ...same, has: `r.${same.column} = f.id`, isInside: false };
      const has = insidesOf(one).map((it) => `r.${same.column} @> ${it}`);
      return has.length > 0 ? { ...same, has: has.join(" or "), isInside: true } : [];
    }),
  );
const anyOf = (uses: readonly Use[]): string =>
  uses.map(({ table, has }) => `exists (select from ${table} r where ${has})`).join(" or ") ||
  "false";

/**
 * PostgreSQL looks into a list only after the rules of who may read, one record after the other. So this finds them with
 * the rights of the project and by an index, and who may read them is asked of those few.
 */
const holdersOf = (uses: readonly Use[]): string => {
  const inside = uses.filter((one) => one.isInside);
  const indexes = inside.map(
    ({ table, column }) =>
      `create index if not exists "${`${table}_${column}_files`.replaceAll('"', "")}" on ${table} using gin (${column} jsonb_path_ops);`,
  );
  const finds = inside.map(
    ({ table, column, has }) =>
      `if place = '${table}.${column}' then return query select r.id from ${table} r where ${has.replaceAll("f.id", "file")}; end if;`,
  );
  return `${indexes.join(" ")}
    create or replace function sawhorse.holders(place text, file text) returns setof text language plpgsql stable security definer set search_path from current as $$ begin ${finds.join(" ")} end $$;
    revoke execute on function sawhorse.holders(text, text) from public;
    perform sawhorse.let('execute on function sawhorse.holders(text, text)');`;
};

/**
 * Whoever may read a record may have its files: PostgreSQL itself says so, by the rules of that model.
 * The list of contents has no owner, so what a forgotten person left behind is still found and removed.
 */
export async function guard(machine: Machine, models: readonly Fields[]): Promise<void> {
  // One question at a time, in a function with the rights of whoever asks: written into the policy itself, PostgreSQL would plan the rules of all these models for every single file.
  const uses = usesOf(models);
  const may = uses.map(({ table, column, has, isInside }) => {
    const which = isInside ? `r.id in (select sawhorse.holders('${table}.${column}', $1))` : has;
    return `if exists (select from ${table} r where ${which.replaceAll("f.id", "$1")}) then return true; end if;`;
  });
  await machine.rows(`do $do$ begin
    perform pg_advisory_xact_lock(hashtext('sawhorse.content'));
    create table if not exists sawhorse.content (id text primary key, keep boolean not null, unused timestamptz, taker text, taken timestamptz);
    ${holdersOf(uses)}
    create or replace function sawhorse.with_record(text) returns boolean language plpgsql stable set search_path from current as $$ begin ${may.join(" ")} return false; end $$;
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
