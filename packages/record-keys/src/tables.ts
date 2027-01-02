/** The keys, and what they are good for at this moment. The project's own code gets no right on the table: only `make`, and only as the project. */
export const TABLES = `
create schema if not exists record_keys;
create table if not exists record_keys.key (id text primary key default sawhorse.new_id(), model text not null, record text not null,
  name text not null, hash text unique, start text not null, made timestamptz not null default now(), by text, used timestamptz,
  until timestamptz, stopped timestamptz, ended timestamptz);
create index if not exists key_record on record_keys.key (model, record);

-- As whom a record asks: with the organization it belongs to. Null: it isn't there, or whom it belongs to has no access any more.
create or replace function record_keys.who(of_model text, which text) returns text language plpgsql stable as $$ declare owned text; gone boolean; place text; begin
  execute format('select coalesce(owner, '''') from %I where id = $1', replace(of_model, '-', '_')) into owned using which;
  if owned is null then return null; end if;
  place := split_part(owned, '@', 2);
  if place <> '' and to_regclass('people.organization') is not null then execute 'select not exists (select from people.organization where id = $1)' into gone using place;
  elsif place = '' and to_regclass('people."user"') is not null then execute 'select roles = ''{}'' from sawhorse.who_is(array[$1], null, null)' into gone using owned; end if;
  return case when not coalesce(gone, false) then 'record:' || of_model || ':' || which || case place when '' then '' else '@' || place end end;
end $$;

-- Core asks before each run and each save. The record is looked at too, so a key is good for nothing once its record is gone, whatever became of the trigger.
create or replace function sawhorse.key_roles(who text, agent text) returns text[] language sql stable as $$
  select case when exists (select from record_keys.key k where k.id = substr(agent, 5) and k.ended is null and k.stopped is null
    and coalesce(k.until > now(), true) and record_keys.who(k.model, k.record) = who) then '{record}' else '{}' end::text[] $$;

create or replace function record_keys.find(given text) returns table (who text, agent text) language plpgsql as $$ declare k record_keys.key; begin
  select * into k from record_keys.key where hash = given;
  if k.id is null then return; end if;
  who := record_keys.who(k.model, k.record); agent := 'key:' || k.id;
  if sawhorse.roles(who, agent) = '{}' then return; end if;
  update record_keys.key r set used = now() where r.id = k.id and coalesce(r.used < now() - interval '1 minute', true);
  return next;
end $$;

-- Two at a time: the new one works before the old one ends.
create or replace function record_keys.make(of_model text, of_record text, called text, its_hash text, its_start text, made_by text, ends timestamptz)
returns setof record_keys.key language plpgsql security definer set search_path = pg_catalog, public as $$ begin
  if not coalesce(nullif(current_setting('app.roles', true), '')::text[] && '{project}', true) then raise exception 'Only the project makes keys in code: asProject.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(of_model || of_record, 78));
  if record_keys.who(of_model, of_record) is null then raise exception 'There is no such %.', of_model; end if;
  if (select count(*) from record_keys.key where model = of_model and record = of_record and ended is null and coalesce(until > now(), true)) >= 2 then return; end if;
  return query insert into record_keys.key (model, record, name, hash, start, by, until) values (of_model, of_record, called, its_hash, its_start, made_by, ends) returning *;
end $$;
revoke execute on function record_keys.make from public;
select sawhorse.let('usage on schema record_keys'), sawhorse.let('execute on function record_keys.make');

-- They go with the record, and when it gets another owner: what the old one left somewhere would go on writing for the new one.
create or replace function record_keys.go() returns trigger language plpgsql security definer set search_path = pg_catalog as $$ begin
  if tg_op = 'DELETE' or old.owner is distinct from new.owner then
    delete from record_keys.key where model = replace(tg_table_name, '_', '-') and record = old.id; end if;
  return null;
end $$;`;

/** In the same step as the deletion, whoever deletes and with whatever library. */
export const triggerOn = (model: string): string =>
  `create or replace trigger record_keys after delete or update of owner on "${model.replaceAll("-", "_")}" for each row execute function record_keys.go()`;

export const COLUMNS = "id, name, start, made, by, used, until, stopped, ended";
