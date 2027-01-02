import type { PoolClient } from "pg";

/** The machine as plain PostgreSQL. A later version adds a text to the list and never changes one. */
export const tables: readonly string[] = [
  `
-- The one table of calls. Plain PostgreSQL 17 or newer, for any language.
-- Everything that happens is a call. The program runs it; these tables and functions decide who may, once, and what is next.
create schema if not exists sawhorse;
do $$ begin create role app nologin; exception when duplicate_object then null; end $$; grant app to current_user; -- the project's own code runs as this role, and reaches only its models
grant usage on schema sawhorse to app;

-- Which installation this is. A restored copy keeps its id, a second installation has another.
create table sawhorse.place (id uuid primary key default gen_random_uuid());
insert into sawhorse.place default values;

create table sawhorse.worker (id uuid primary key, seen timestamptz not null);

create table sawhorse.call (
  id bigint generated always as identity primary key,
  parent bigint,                                -- the call that made this one
  name text not null, key text not null,        -- the same name and key happen once
  who text,                                     -- for whom: "ana", "ana@acme" in an organization, "guest:…". Null: the project itself
  input jsonb, output jsonb, trouble text,
  status text not null default 'queued' check (status in ('queued', 'running', 'waiting', 'begun', 'done', 'failed')), -- waiting: for a person or a call. begun: a step that went outside
  due timestamptz not null default now(),
  turn int not null default 0,                  -- goes up each time it is taken. Only the holder of the last turn may write
  tries int not null default 0,                 -- how often it was taken since it last got further
  wake int not null default 0,                  -- how often something it may wait for has ended
  worker uuid, cost numeric not null default 0,
  agent text,                                   -- what does it in that person's name
  asks text,                                    -- a question: the role that has to say yes. Null: whoever asked
  at timestamptz not null default now(), ended timestamptz,
  unique (name, key)
) with (fillfactor = 80);
create index on sawhorse.call (due, id) where status = 'queued';
create index on sawhorse.call (worker) where status = 'running';
create index on sawhorse.call (who, id) where status = 'waiting';
create index on sawhorse.call (asks, id) where status = 'waiting' and asks is not null;
create index on sawhorse.call (who, id);
create index on sawhorse.call (parent) where parent is not null;
create index on sawhorse.call (ended) where parent is null;

create table sawhorse.change (
  id bigint generated always as identity primary key, call bigint not null, model text not null, record text not null,
  before jsonb, after jsonb);
create index on sawhorse.change (call);
create index on sawhorse.change (model, record, id);

-- Where old calls go. A key stays known there, so the same thing still doesn't happen twice.
create table sawhorse.call_old (like sawhorse.call including defaults, primary key (id), unique (name, key));
create index on sawhorse.call_old (who, id);
create index on sawhorse.call_old (parent) where parent is not null;
create table sawhorse.change_old (like sawhorse.change, primary key (id));
create index on sawhorse.change_old (call);
create view sawhorse.every_call as select * from sawhorse.call union all select * from sawhorse.call_old;
create view sawhorse.every_change as select * from sawhorse.change union all select * from sawhorse.change_old;

-- What a person may read of it: their own.
create view sawhorse.mine with (security_barrier) as
  select id, parent, name, input, output, trouble, status, due, at, ended, agent from sawhorse.every_call where who = current_setting('app.who', true);
grant select on sawhorse.mine to app;

-- The key for an outside company: always the same for this call or step, never the same elsewhere, no name in it.
create function sawhorse.outside(which bigint) returns uuid language sql stable as $$
  select md5(id || '/' || which)::uuid from sawhorse.place $$;

-- Writes a call down once, with the agent of the one above it. "fresh" is false when it was there already.
create function sawhorse.note(called text, once text, given jsonb, whose text, above bigint default null, how text default 'queued',
  said jsonb default null, at_time timestamptz default now(), through text default null, whom text default null,
  out fresh boolean, out call sawhorse.call) language plpgsql as $$ begin
  insert into sawhorse.call (name, key, input, who, parent, status, output, due, ended, agent, asks)
    values (called, once, given, whose, above, how, said, at_time, case when how = 'done' then now() end,
      coalesce(through, (select k.agent from sawhorse.call k where k.id = above)), whom)
    on conflict (name, key) do nothing returning * into call;
  fresh := found;
  if not fresh then select * into call from sawhorse.call c where c.name = called and c.key = once; end if;
  if exists (select from sawhorse.call_old o where o.name = called and o.key = once) then
    if fresh then delete from sawhorse.call c where c.id = (call).id; end if;
    fresh := false; select * into call from sawhorse.call_old o where o.name = called and o.key = once;
  end if;
end $$;

-- Tells whoever looks at this call, or at one above it, that something moved.
create function sawhorse.moved(which bigint) returns bigint language sql as $$
  with recursive up as (select id, parent from sawhorse.call where id = which union all select c.id, c.parent from sawhorse.call c join up on c.id = up.parent)
  select count(pg_notify('sawhorse', id::text)) from up $$;

-- Ends a call, only for who holds its last turn, and wakes the one above. False: somebody else has it now.
create function sawhorse.finish(which bigint, my_turn int, how text, said jsonb default null, why text default null, again timestamptz default null)
returns boolean language plpgsql as $$ declare above bigint; begin
  update sawhorse.call set status = how, output = said, trouble = why, due = coalesce(again, due), worker = null,
    ended = case when how in ('done', 'failed') then now() end
    where id = which and turn = my_turn and status = 'running' returning parent into above;
  if not found then return false; end if;
  if how in ('done', 'failed') then -- what it still asked for is no longer needed
    update sawhorse.call set status = 'failed', trouble = 'no longer needed', ended = now() where parent = which and status in ('waiting', 'begun') and name like '%:%';
  end if;
  if how in ('done', 'failed') and above is not null then
    update sawhorse.call set wake = wake + 1, due = case when status = 'waiting' then now() else due end,
      status = case when status = 'waiting' then 'queued' else status end where id = above;
  end if;
  perform sawhorse.moved(which);
  return true;
end $$;

-- Work for this program: what is due, and what others lost. "held" is what it still works on: a program that lives but
-- could not write down an end has lost that call too. A call that keeps taking its program down with it fails.
create function sawhorse.take(me uuid, held bigint[], many int, patience interval default '30 seconds', most_tries int default 10)
returns setof sawhorse.call language plpgsql as $$ declare lost record; begin
  insert into sawhorse.worker values (me, now()) on conflict (id) do update set seen = now();
  for lost in select id, turn, tries from sawhorse.call where status = 'running'
      and (worker = me and id <> all (held) or not exists (select from sawhorse.worker w where w.id = worker and seen > now() - patience))
      for update skip locked loop
    if lost.tries < most_tries then perform sawhorse.finish(lost.id, lost.turn, 'queued');
    else perform sawhorse.finish(lost.id, lost.turn, 'failed', null, 'its program died ' || lost.tries || ' times'); end if;
  end loop;
  return query update sawhorse.call set status = 'running', turn = turn + 1, tries = tries + 1, worker = me where id in (
    select id from sawhorse.call where status = 'queued' and due <= now() order by due, id limit many for update skip locked) returning *;
end $$;

-- Waits, unless something ended since this turn began ("seen" is its "wake" from then). With a time: until then at most.
create function sawhorse.pause(which bigint, my_turn int, seen int, until timestamptz default null) returns boolean language sql as $$
  update sawhorse.call set worker = null, tries = 0, due = case when wake > seen then now() else coalesce(until, due) end,
    status = case when wake > seen or until is not null then 'queued' else 'waiting' end
  where id = which and turn = my_turn and status = 'running' returning sawhorse.moved(id) is not null $$;

-- A person's yes or no. Whether this person may say it is asked before.
create function sawhorse.answer(which bigint, yes boolean, by_whom text) returns boolean language plpgsql as $$ declare t int; begin
  update sawhorse.call set status = 'running' where id = which and status = 'waiting' and name like '%:%' returning turn into t;
  return found and sawhorse.finish(which, t, 'done', jsonb_build_object('yes', yes, 'by', by_whom));
end $$;

-- A step that reaches outside. It is written down BEFORE it goes, so a repeat is known to be one.
-- "outside" is the key to give to the company.
-- how = 'go': do it.  'done': here is what it said.  'again': it may have happened. Do it again with the same key.
-- 'unsure': it may have happened, longer ago than the company remembers keys. Ask the company, or a person, then "settle". Never just repeat.
create function sawhorse.go_outside(which bigint, my_turn int, step text, remembers interval default '24 hours',
  out how text, out outside uuid, out output jsonb, out step_id bigint) language plpgsql as $$
declare mine sawhorse.call; made record; begin
  select * into mine from sawhorse.call where id = which and turn = my_turn and status = 'running' for share;
  if not found then how := 'lost'; return; end if;
  select * into made from sawhorse.note(mine.name || ':' || step, which::text, null, mine.who, which, 'begun');
  step_id := (made.call).id; output := (made.call).output;
  outside := sawhorse.outside(step_id);
  how := case when made.fresh then 'go' when (made.call).status = 'done' then 'done' when (made.call).at > now() - remembers then 'again' else 'unsure' end;
  if how = 'unsure' then update sawhorse.call set status = 'waiting' where id = step_id; end if;
end $$;
create function sawhorse.came_back(which bigint, my_turn int, step bigint, said jsonb, paid numeric default 0) returns boolean language plpgsql as $$ begin
  update sawhorse.call set tries = 0, cost = cost + paid where id = which and turn = my_turn and status = 'running';
  if not found then return false; end if;
  update sawhorse.call set status = 'done', output = said, cost = paid, ended = now() where id = step and status = 'begun';
  return found;
end $$;
-- For an unsure step: it had happened (and this is what it said), or it had not and may go now, with the same key.
create function sawhorse.settle(step bigint, happened boolean, said jsonb default null) returns boolean language plpgsql as $$ declare t int; above bigint; begin
  if happened then
    update sawhorse.call set status = 'running' where id = step and status = 'waiting' returning turn into t;
    return found and sawhorse.finish(step, t, 'done', said);
  end if;
  update sawhorse.call set status = 'begun', at = now() where id = step and status = 'waiting' returning parent into above;
  if not found then return false; end if;
  update sawhorse.call set wake = wake + 1, due = now(), status = 'queued' where id = above and status = 'waiting';
  perform pg_notify('sawhorse', '');
  return true;
end $$;

-- What somebody is at this moment. Nobody any more: an empty list. Sign-in puts its own in this place, so a later text here must leave it alone.
create function sawhorse.roles(who text, agent text default null) returns text[] language sql stable as $$
  select case when who is null then '{project}' when who like 'guest:%' then '{guest}' else '{user}' end::text[] $$;

-- From here to the end of the transaction, the project's code: as this person, inside this call.
-- "whole" is false for an agent that nobody gave more: it is only what everybody is.
create function sawhorse.enter(which bigint, whose text, through text, whole boolean) returns void language sql as $$
  select set_config('app.who', case when roles = '{}' then '' else coalesce(whose, '') end, true),
    set_config('app.org', case when roles = '{}' then '' else split_part(coalesce(whose, ''), '@', 2) end, true),
    set_config('app.roles', array(select r from unnest(roles) r where whole or r in ('guest', 'user', 'project'))::text, true),
    set_config('app.call', which::text, true), set_config('role', 'app', true)
  from (select sawhorse.roles(whose, through) as roles) it $$;

-- What is listened for. "what": created, changed or removed. With a field: only when that one changed.
create table sawhorse.listener (name text not null, model text not null, what text not null, field text);
create index on sawhorse.listener (model);

-- Every change of a model, whoever makes it and with whatever library. Outside a call it is refused. A listener becomes a call of its own
-- in the same transaction; what a listener changes itself, it is not told.
create function sawhorse.record() returns trigger language plpgsql security definer set search_path = pg_catalog as $$
declare here bigint := current_setting('app.call'); was jsonb; is_now jsonb; made bigint; l record; begin
  if tg_op <> 'INSERT' then was := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then is_now := to_jsonb(new); end if;
  insert into sawhorse.change (call, model, record, before, after) values (here, tg_table_name, coalesce(is_now, was)->>'id', was, is_now) returning id into made;
  for l in select distinct i.name, c.who from sawhorse.listener i join sawhorse.call c on c.id = here
      where i.model = tg_table_name and i.what = case tg_op when 'INSERT' then 'created' when 'UPDATE' then 'changed' else 'removed' end
        and (i.field is null or was->i.field is distinct from is_now->i.field) and i.name <> c.name loop
    perform sawhorse.note(l.name, 'change ' || made, jsonb_build_object('record', coalesce(is_now, was), 'before', case when tg_op = 'UPDATE' then was end, 'by', l.who), null);
  end loop;
  return null;
end $$;

-- For the project's code: starts something in the name of whoever asks, together with what this call saves.
create function sawhorse.begin(called text, given jsonb, at_time timestamptz) returns bigint language sql security definer set search_path = pg_catalog as $$
  select (n.call).id from sawhorse.call c, lateral sawhorse.note(called, gen_random_uuid()::text, given,
    case when current_setting('app.roles')::text[] && '{project}' then null else c.who end, null, 'queued', null, at_time, c.agent) n
  where c.id = current_setting('app.call')::bigint $$;

-- Makes a table a model: its wall, its record. "rule" says which rows a person has; without a word, their own.
create function sawhorse.guard(model regclass, rule text default 'owner = current_setting(''app.who'', true)') returns void language plpgsql as $$ begin
  execute format('alter table %s enable row level security', model);
  execute format('create policy own on %s to app using (coalesce(%s, false)) with check (coalesce(%s, false))', model, rule, rule);
  execute format('grant select, insert, update, delete on %s to app', model);
  execute format('create trigger record after insert or update or delete on %s for each row execute function sawhorse.record()', model);
end $$;

-- Takes back all a call changed, with all it called. Refused when somebody changed a record since. Runs inside a call of its own,
-- so it can be taken back too. Columns that came or went since are left alone.
create function sawhorse.undo(which bigint) returns int language plpgsql as $$
declare c record; is_now jsonb; cols text; same text; n int := 0; begin
  for c in with recursive tree as (select which as id union all select k.id from sawhorse.every_call k join tree t on k.parent = t.id)
           select ch.* from sawhorse.every_change ch join tree t on ch.call = t.id order by ch.id desc loop
    select format('id = $1::%s', format_type(atttypid, atttypmod)) into same from pg_attribute where attrelid = format('%I', c.model)::regclass and attname = 'id';
    execute format('select to_jsonb(t) from %I t where %s for update', c.model, same) into is_now using c.record;
    if (is_now is null) <> (c.after is null) or exists (select from jsonb_each(c.after) a where is_now ? a.key and is_now -> a.key <> a.value) then
      raise exception 'changed_since: % %', c.model, c.record; end if;
    if c.before is null then execute format('delete from %I where %s', c.model, same) using c.record;
    elsif c.after is null then execute format('insert into %I select * from jsonb_populate_record(null::%I, $1)', c.model, c.model) using c.before;
    else
      select string_agg(quote_ident(attname), ', ') into cols from pg_attribute where attrelid = format('%I', c.model)::regclass and attnum > 0 and not attisdropped and attgenerated = '' and c.before ? attname;
      execute format('update %I t set (%s) = (select %s from jsonb_populate_record(t, $2)) where %s', c.model, cols, cols, same) using c.record, c.before;
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;

-- Moves old calls away: whole trees only, a few at a time, so nobody waits. Run it from the time table until it says 0.
create function sawhorse.tidy(older interval default '30 days', many int default 1000) returns int language plpgsql as $$
declare ids bigint[]; begin
  delete from sawhorse.worker where seen < now() - interval '1 day';
  with recursive root as (select id from sawhorse.call where parent is null and ended < now() - older order by ended limit many for update skip locked),
    tree as (select id, id as top, true as over from root union all
      select k.id, t.top, k.ended is not null and k.ended < now() - older from sawhorse.call k join tree t on k.parent = t.id)
  select array_agg(id) into ids from tree where top not in (select top from tree where not over);
  with gone as (delete from sawhorse.change where call = any (ids) returning *) insert into sawhorse.change_old select * from gone;
  with gone as (delete from sawhorse.call where id = any (ids) returning *) insert into sawhorse.call_old select * from gone;
  return coalesce(cardinality(ids), 0);
end $$;

-- A free program hears of new work at once. Asking now and then stays as the net.
create function sawhorse.ring() returns trigger language plpgsql as $$ begin perform pg_notify('sawhorse', ''); return null; end $$;
create trigger ring after insert on sawhorse.call for each statement execute function sawhorse.ring();

-- The questions somebody may answer: their own, and those for a role they have. A role of an organization counts inside it only.
create function sawhorse.asked(by_whom text) returns setof sawhorse.call language sql stable as $$
  select * from sawhorse.call where status = 'waiting' and name like '%:%' and who = by_whom and asks is null and sawhorse.roles(by_whom) <> '{}'
  union all
  select * from sawhorse.call where status = 'waiting' and asks = any (sawhorse.roles(by_whom))
    and (asks not like 'organization:%' or split_part(who, '@', 2) = split_part(by_whom, '@', 2)) $$;

-- A guest turned out to be somebody: their calls and rows are that person's from now on. What runs at this moment begins again as that person.
-- The rows are looked at twice: a call that ended in between may have left one. One that this person has already, and may have only once, stays behind.
create function sawhorse.become(guest text, person text) returns void language plpgsql as $$
declare model regclass; place tid; own jsonb := jsonb_build_object('owner', person); begin
  perform pg_advisory_xact_lock(hashtext(guest));
  perform set_config('app.call', (select (n.call).id::text from sawhorse.note('become', gen_random_uuid()::text, to_jsonb(guest), person, null, 'done') n), true);
  for pass in 1..2 loop
    for model in select polrelid from pg_policy where polname = 'own' and exists
        (select from pg_attribute where attrelid = polrelid and attname = 'owner' and not attisdropped) loop
      for place in execute format('select ctid from %s where owner = $1', model) using guest loop
        begin execute format('update %s set owner = $3 where ctid = $1 and owner = $2', model) using place, guest, person;
        exception when unique_violation then null; end;
      end loop;
    end loop;
    exit when pass = 2;
    -- So that what the guest did can still be taken back.
    update sawhorse.change set before = before || case when before->>'owner' = guest then own else '{}' end,
      after = after || case when after->>'owner' = guest then own else '{}' end where call in (select id from sawhorse.call where who = guest);
    update sawhorse.change_old set before = before || case when before->>'owner' = guest then own else '{}' end,
      after = after || case when after->>'owner' = guest then own else '{}' end where call in (select id from sawhorse.call_old where who = guest);
    update sawhorse.call_old set who = person where who = guest;
    update sawhorse.call set who = person, turn = turn + (status = 'running')::int, worker = null,
      status = case status when 'running' then 'queued' else status end where who = guest;
  end loop;
end $$;

-- What each model looked like when its table was last brought up to date.
create table sawhorse.model (name text primary key, shape jsonb not null);

-- A short name for a record that nobody can guess: 12 signs, fit for an address.
create function sawhorse.new_id() returns text language sql volatile as $$
  select substr(translate(encode(uuid_send(gen_random_uuid()), 'base64'), '+/=', 'xyz'), 1, 12) $$;

-- Tells every program that something in this model changed. Many changes in one transaction are told once.
create function sawhorse.changed() returns trigger language plpgsql security definer set search_path = pg_catalog as $$ begin
  perform pg_notify('sawhorse_news', json_build_object('id', 'model:' || tg_table_name, 'news', null)::text); return null; end $$;

-- The same for the project's code, inside a call: one's own calls. An admin and the project itself: anybody's. Null: not theirs, or not there.
create function sawhorse.take_back(which bigint) returns int language plpgsql security definer set search_path = pg_catalog, public as $$ begin
  if not exists (select from sawhorse.every_call where id = which and (who = nullif(current_setting('app.who'), '')
    or current_setting('app.roles')::text[] && '{admin,project}')) then return null; end if;
  return sawhorse.undo(which);
end $$;

revoke execute on all functions in schema sawhorse from public;
grant execute on function sawhorse.begin(text, jsonb, timestamptz), sawhorse.take_back(bigint), sawhorse.new_id() to app;
`,
  `
-- How often somebody asked for something in this minute, hour or day.
create unlogged table sawhorse.used (what text, slot bigint, times int not null, until timestamptz not null, primary key (what, slot));
create index on sawhorse.used (until);
create function sawhorse.use(asked text, each_time interval) returns int language sql as $$
  with gone as (delete from sawhorse.used where until < now() - interval '1 minute')
  insert into sawhorse.used as u values (md5(asked), floor(extract(epoch from now()) / extract(epoch from each_time)), 1, now() + each_time)
    on conflict (what, slot) do update set times = u.times + 1 returning times $$;

-- Forgets these persons: their records go, and what was said by them or about their records. That it happened stays.
-- For the project's code, inside a call: for oneself, or for anybody as an admin or the project. False: not allowed.
create function sawhorse.forget(whom text[]) returns boolean language plpgsql security definer set search_path = pg_catalog, public as $$
declare model regclass; old text; here bigint := current_setting('app.call'); about bigint[] := '{}'; told text[] := '{}'; begin
  if not (whom <@ array[nullif(current_setting('app.who'), '')] or current_setting('app.roles')::text[] && '{admin,project}') then return false; end if;
  for model in select polrelid from pg_policy where polname = 'own' and exists
      (select from pg_attribute where attrelid = polrelid and attname = 'owner' and not attisdropped) loop
    execute format('delete from %s where owner = any ($1)', model) using whom;
  end loop;
  foreach old in array '{"",_old}'::text[] loop
    execute format('with g as (update sawhorse.change%s set before = null, after = null where before->>''owner'' = any ($1) or after->>''owner'' = any ($1) returning id, call)
      select $2 || coalesce(array_agg(call), ''{}''), $3 || coalesce(array_agg(''change '' || id), ''{}'') from g', old) into about, told using whom, about, told;
  end loop;
  foreach old in array '{"",_old}'::text[] loop
    execute format('update sawhorse.call%s set input = null, output = null, trouble = null, ended = coalesce(ended, case when id <> $4 and (who = any ($1) or key = any ($3)) then now() end),
      status = case when ended is null and id <> $4 and (who = any ($1) or key = any ($3)) then ''failed'' else status end,
      key = case when who = any ($1) then ''gone '' || id else key end, who = case when who = any ($1) then ''gone'' else who end
      where who = any ($1) or id = any ($2) or key = any ($3)', old) using whom, about, told, here;
  end loop;
  return true;
end $$;
revoke execute on all functions in schema sawhorse from public;
grant execute on function sawhorse.forget(text[]) to app;
`,
  // A model may be called like a type of PostgreSQL: "text", "date", "path".
  `do $$ begin execute replace(pg_get_functiondef('sawhorse.undo(bigint)'::regprocedure), '(null::%I,', '((select e from %I e where false),'); end $$`,
  // For tables made by hand, by the framework or an add-on: what the project's own code may do there.
  `create function sawhorse.let(what text) returns void language plpgsql as $$ begin execute 'grant ' || what || ' to app'; end $$`,
  `
-- Whether this call, or one above it, is one of those that go apart from the rest.
create function sawhorse.goes_apart(which bigint, names text[]) returns boolean language sql stable as $$
  with recursive up as (select name, parent from sawhorse.call where id = which
    union all select c.name, c.parent from sawhorse.call c join up on c.id = up.parent)
  select bool_or(name = any (names)) from up $$;
-- A program may take only those ("mine"), or only the others.
do $$ declare was text := pg_get_functiondef('sawhorse.take'::regproc); begin
  drop function sawhorse.take;
  execute replace(replace(was, 'most_tries integer DEFAULT 10)', 'most_tries integer DEFAULT 10, names text[] DEFAULT NULL, mine boolean DEFAULT true)'),
    'due <= now() order', 'due <= now() and (names is null or sawhorse.goes_apart(id, names) = mine) order');
end $$;
revoke execute on all functions in schema sawhorse from public;
`,
  // Who wants the same room waits in a line. Without it many at once would wait for each other, and PostgreSQL would end some of them after a second.
  `create function sawhorse.in_line() returns trigger language plpgsql as $$ begin
  perform pg_advisory_xact_lock(hashtextextended(concat_ws('/', tg_table_name, (select string_agg(to_jsonb(new)->>one, '/') from unnest(tg_argv) one)), 0));
  return new; end $$;
grant execute on function sawhorse.in_line() to app;
`,
  // The history of a record goes on where old changes lie.
  "create index on sawhorse.change_old (model, record, id)",
  `
-- The language each person was last seen with: for what is said to them later.
create table sawhorse.language (who text primary key, language text not null);
create function sawhorse.language_of(whom text) returns text language sql stable as $$ select language from sawhorse.language where who = split_part(whom, '@', 1) $$;
do $$ begin execute replace(pg_get_functiondef('sawhorse.forget(text[])'::regprocedure), 'return true;', 'delete from sawhorse.language where who = any (whom); return true;'); end $$;
revoke execute on function sawhorse.language_of(text) from public;
`,
  `
-- Writes a call down with a question that a person has to answer before it runs. "why": what the question is called.
create function sawhorse.note_asked(called text, once text, given jsonb, whose text, above bigint, through text, whom text, why text) returns sawhorse.call
language plpgsql as $$ declare made record; begin
  select * into made from sawhorse.note(called, once, given, whose, above, 'queued', null, now(), through);
  if made.fresh then perform sawhorse.note(called || ':' || why, (made.call).id::text, given, whose, (made.call).id, 'waiting', null, now(), null, whom); end if;
  return made.call;
end $$;

-- Ends a call and all below it, whoever holds them: their turn is over. False: it had ended.
create function sawhorse.stop(which bigint, why text) returns boolean language plpgsql as $$ declare ids bigint[]; begin
  with recursive tree as (select id, status, 0 as deep from sawhorse.call where id = which
    union all select k.id, k.status, deep + 1 from sawhorse.call k join tree t on k.parent = t.id where t.status not in ('done', 'failed'))
  select array_agg(id order by deep) into ids from tree where status not in ('done', 'failed');
  if ids is null or ids[1] <> which then return false; end if;
  update sawhorse.call set status = 'failed', trouble = why, output = '{"code": "stopped", "status": 409}', turn = turn + 1, worker = null, ended = now()
    where id = any (ids) and status not in ('done', 'failed');
  update sawhorse.call set wake = wake + 1, due = case when status = 'waiting' then now() else due end,
    status = case when status = 'waiting' then 'queued' else status end where id = (select parent from sawhorse.call where id = which);
  perform pg_notify('sawhorse_news', json_build_object('id', id::text, 'news', json_build_object('stopped', true))::text) from unnest(ids) id;
  perform sawhorse.moved(which);
  return true;
end $$;

-- Says something to a call that is not done. False: it is, and will never read it.
create function sawhorse.steer(which bigint, said jsonb) returns boolean language plpgsql as $$ declare c sawhorse.call; begin
  select * into c from sawhorse.call where id = which and status in ('queued', 'running', 'waiting') for update;
  if not found then return false; end if;
  perform sawhorse.note(c.name || ':said', gen_random_uuid()::text, said, c.who, which, 'done');
  perform sawhorse.moved(which);
  return true;
end $$;

-- For the framework inside a call: what was said to it. "last": nothing more can be said until it has ended.
create function sawhorse.heard(last boolean) returns setof jsonb language plpgsql security definer set search_path = pg_catalog as $$ declare me bigint := current_setting('app.call'); begin
  if last then perform from sawhorse.call where id = me for update; end if;
  return query select k.input from sawhorse.call k join sawhorse.call c on c.id = me where k.parent = me and k.name = c.name || ':said' order by k.id;
end $$;
revoke execute on all functions in schema sawhorse from public;
grant execute on function sawhorse.heard(boolean) to app;
`,
  // The functions of a view run as whoever asks, so its walls hold for what they look at as well.
  `
-- Who may change a record may see what became of it, and nobody else: what it was before others could read it stays theirs.
create function sawhorse.rule_of(which text) returns text language sql stable security definer set search_path = pg_catalog as $$
  select shape->'rules'->>1 from sawhorse.model where replace(name, '-', '_') = which $$;
create function sawhorse.may_change(which text, one text) returns boolean language plpgsql stable as $$ declare yes boolean; begin
  execute format('select exists (select from %I where id = $1 and (%s))', which, coalesce(sawhorse.rule_of(which), 'false')) into yes using one;
  return yes; end $$;
create view sawhorse.history with (security_barrier) as
  select ch.id, ch.model, ch.record, ch.before, ch.after, c.name, c.who, c.agent, coalesce(c.ended, c.at) as at
  from sawhorse.every_change ch join sawhorse.every_call c on c.id = ch.call where sawhorse.may_change(ch.model, ch.record);
grant select on sawhorse.history to app;
revoke execute on function sawhorse.rule_of(text), sawhorse.may_change(text, text) from public;
grant execute on function sawhorse.rule_of(text), sawhorse.may_change(text, text) to app;
`,
  `
-- What was spent on something in a day or a month, in dollars. Also what is put aside for a moment.
create table sawhorse.spent (what text primary key, amount numeric not null default 0, until timestamptz not null);
create index on sawhorse.spent (until);
-- Puts this much aside in all of them, or in none. Gives the number of the first that would pass its limit, null when it is done.
create function sawhorse.put_aside(whats text[], most numeric[], amount numeric, untils timestamptz[]) returns int language plpgsql as $$ declare full_one int; begin
  delete from sawhorse.spent where until < now();
  insert into sawhorse.spent (what, until) select md5(w), u from unnest(whats, untils) x(w, u) order by md5(w) on conflict do nothing;
  perform from sawhorse.spent where what in (select md5(w) from unnest(whats) w) order by what for update;
  select min(n) into full_one from unnest(whats, most) with ordinality x(w, m, n) join sawhorse.spent s on s.what = md5(w) where s.amount + put_aside.amount > m;
  if full_one is null then update sawhorse.spent s set amount = s.amount + put_aside.amount where what in (select md5(w) from unnest(whats) w); end if;
  return full_one;
end $$;
-- What it cost in the end, in the place of what was put aside. It stands at the call as well.
create function sawhorse.settle_up(which bigint, whats text[], aside numeric, paid numeric) returns void language sql as $$
  update sawhorse.spent set amount = amount - aside + paid where what in (select md5(w) from unnest(whats) w);
  update sawhorse.call set cost = cost + paid where id = which $$;
revoke execute on all functions in schema sawhorse from public;
`,
  // What went with a record comes back with it, whichever is put back first: each link is looked at once all are there.
  `
do $$ declare one record; begin
  for one in select conrelid::regclass as model, conname from pg_constraint where contype = 'f' and not condeferrable and conrelid in (select polrelid from pg_policy where polname = 'own') loop
    execute format('alter table %s alter constraint %I deferrable', one.model, one.conname);
  end loop;
end $$;
do $$ begin execute replace(replace(pg_get_functiondef('sawhorse.undo(bigint)'::regprocedure), 'n int := 0; begin', 'n int := 0; begin set constraints all deferred;'), 'return n;', 'set constraints all immediate; return n;'); end $$;
`,
  `
-- All there is about these persons: their records by model, and what they asked for.
create function sawhorse.copy_of(whom text[]) returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare model regclass; theirs jsonb; records jsonb := '{}'; begin
  for model in select polrelid from pg_policy where polname = 'own' and exists
      (select from pg_attribute where attrelid = polrelid and attname = 'owner' and not attisdropped) loop
    execute format('select jsonb_agg(to_jsonb(m)) from %s m where owner = any ($1)', model) into theirs using whom;
    records := records || jsonb_build_object(model, coalesce(theirs, '[]'));
  end loop;
  return jsonb_build_object('records', records, 'calls', (select coalesce(jsonb_agg(jsonb_build_object('at', at, 'name', name, 'input', input, 'output', output) order by id), '[]')
    from (select * from sawhorse.call union all select * from sawhorse.call_old) c where who = any (whom) and parent is null));
end $$;
revoke execute on function sawhorse.copy_of(text[]) from public;
`,
  // Records of a model that is "forGood" are written once. Forgetting a person leaves them: whoever keeps them has to.
  `create function sawhorse.for_good() returns trigger language plpgsql as $$ begin raise exception 'written for good' using errcode = 'SH001'; end $$;
grant execute on function sawhorse.for_good() to app;
do $$ begin execute replace(pg_get_functiondef('sawhorse.forget(text[])'::regprocedure), 'where polname = ''own''', 'where polname = ''own'' and not exists (select from pg_trigger where tgrelid = polrelid and tgname = ''for_good'')'); end $$;
`,
  // Nobody waits for what the project itself began either, such as a tool that a webhook starts.
  `create or replace function sawhorse.goes_apart(which bigint, names text[]) returns boolean language sql stable as $$
  with recursive up as (select name, parent, who from sawhorse.call where id = which
    union all select c.name, c.parent, c.who from sawhorse.call c join up on c.id = up.parent)
  select bool_or(name = any (names) or who is null) from up $$;
`,
  // What happened in the last days, and what may be forgotten.
  `
create index on sawhorse.call (at);
create index on sawhorse.call_old (at);
create index on sawhorse.call_old (ended);
`,
  // "ahead": somebody waits for it, or for a call above it. It goes before all that happens by itself, which gets "behind" places at most. Only these two lose the rights everybody has: others made functions here as well.
  `alter table sawhorse.call add ahead boolean not null default false;
alter table sawhorse.call_old add ahead boolean not null default false;
create index on sawhorse.call (ahead, due, id) where status = 'queued';
drop index if exists sawhorse.call_due_id_idx;
do $$ declare was text := pg_get_functiondef('sawhorse.note'::regproc); begin
  drop function sawhorse.note;
  execute replace(replace(replace(was, 'whom text DEFAULT NULL::text', 'whom text DEFAULT NULL::text, awaited boolean DEFAULT false'),
    'agent, asks)', 'agent, asks, ahead)'), 'k.id = above)), whom)', 'k.id = above)), whom, awaited or coalesce((select k.ahead from sawhorse.call k where k.id = above), false))');
  was := pg_get_functiondef('sawhorse.take'::regproc);
  drop function sawhorse.take;
  execute regexp_replace(replace(replace(was, 'mine boolean DEFAULT true)', 'mine boolean DEFAULT true, behind integer DEFAULT NULL)'),
    'declare lost record;', 'declare lost record; first bigint[]; rest bigint[];'),
    'return query update .* returning [*];', $new$first := array(select id from sawhorse.call where status = 'queued' and ahead and due <= now()
    and (names is null or sawhorse.goes_apart(id, names) = mine) order by due, id limit many for update skip locked);
  rest := array(select id from sawhorse.call where status = 'queued' and not ahead and due <= now()
    and (names is null or sawhorse.goes_apart(id, names) = mine) order by due, id limit least(behind, many - cardinality(first)) for update skip locked);
  return query update sawhorse.call set status = 'running', turn = turn + 1, tries = tries + 1, worker = me where id = any (first || rest) returning *;$new$);
end $$;
revoke execute on function sawhorse.note, sawhorse.take from public;
`,
  `
-- The same as begin, once for each key.
create function sawhorse.begin(called text, given jsonb, at_time timestamptz, once text) returns bigint language sql security definer set search_path = pg_catalog as $$
  select (n.call).id from sawhorse.call c, lateral sawhorse.note(called, 'once ' || once, given,
    case when current_setting('app.roles')::text[] && '{project}' then null else c.who end, null, 'queued', null, at_time, c.agent) n
  where c.id = current_setting('app.call')::bigint $$;
revoke execute on function sawhorse.begin(text, jsonb, timestamptz, text) from public;
grant execute on function sawhorse.begin(text, jsonb, timestamptz, text) to app;
`,
  // A model with "history: false": its trigger has a word with it. One empty line for each call says that it wrote there, so that nobody takes the call back by halves.
  `do $do$ begin
  execute replace(replace(pg_get_functiondef('sawhorse.record()'::regprocedure), 'insert into sawhorse.change (', $new$if tg_nargs > 0 then
    made := nextval(pg_get_serial_sequence('sawhorse.change', 'id'));
    if current_setting('app.unkept', true) is distinct from here || tg_table_name then
      insert into sawhorse.change (call, model, record) values (here, tg_table_name, '');
      perform set_config('app.unkept', here || tg_table_name, true);
    end if;
  else insert into sawhorse.change ($new$), 'returning id into made;', 'returning id into made; end if;');
  execute replace(pg_get_functiondef('sawhorse.undo(bigint)'::regprocedure), 'order by ch.id desc loop', $new$order by ch.id desc loop
    if c.record = '' then raise exception 'no_history: %', replace(c.model, '_', '-'); end if;$new$);
end $do$`,
  // A record may ask in its own name, as "record:sensor:<id>", with a key that an add-on made for it. The add-on puts its own text in the place of key_roles, as sign-in does with roles. Until then nobody gets in that way.
  `create function sawhorse.key_roles(who text, agent text) returns text[] language sql stable as $$ select '{}'::text[] $$;
do $do$ begin
  execute replace(pg_get_functiondef('sawhorse.roles(text, text)'::regprocedure), 'select case when who is null', 'select case when who like ''record:%'' then sawhorse.key_roles(who, agent) when who is null');
end $do$`,
  // What goes into an action with "secret" and comes out of it, with all it did on the way: erased when it was given, or an hour after the last that may still need it.
  `create table sawhorse.unkept (call bigint primary key);
create function sawhorse.unkeep(which bigint default null) returns void language sql as $$
  with recursive over as (delete from sawhorse.unkept u using sawhorse.every_call c where c.id = u.call and c.ended is not null and (u.call = which or which is null and not exists (
      with recursive up as (select k.parent, k.ended from sawhorse.every_call k where k.id = u.call union all select k.parent, k.ended from sawhorse.every_call k join up on k.id = up.parent)
      select from up where ended is null or ended > now() - interval '1 hour')) returning u.call as id),
    tree as (select id from over union all select c.id from sawhorse.call c join tree on c.parent = tree.id)
  update sawhorse.call set input = null, output = case when status = 'done' then '{"secret": true}'::jsonb else output end where id in (select id from tree) $$;`,
];

/** The role the project's own code runs as. Roles belong to the whole server, so each database has one of its own; one that is there already keeps its first. */
const role = `select coalesce(
  (select substring(prosrc from $$'role', '(\\w+)'$$) from pg_proc where oid = to_regproc('sawhorse.enter')),
  (select 'app_' || oid from pg_database where datname = current_database())) as role`;

/** An account that may not make roles is given one by hand. */
const makeRole = `do $$ begin
  if to_regrole('app') is null then create role app nologin; end if;
  if not pg_has_role('app', 'set') then grant app to current_user; end if;
exception when insufficient_privilege then
  raise exception 'This account may not make the role the project needs. An administrator of the database runs once: create role app; grant app to %;', quote_ident(current_user);
end $$;`;

/** The texts this database doesn't have yet, with its own role in the place of "app". */
export async function missing(client: Pick<PoolClient, "query">, at: number): Promise<string[]> {
  const own: string = (await client.query(role)).rows[0].role;
  return tables
    .slice(at)
    .map((text) => text.replace(/^do .* create role .*$/m, () => makeRole))
    .map((text) => text.replaceAll(/\bapp\b(?!\.)/g, own));
}
