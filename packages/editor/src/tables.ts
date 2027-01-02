/** A text several people write in: `base` is how it was when the record said `words`, and each change since is a step. It goes when nobody opened it for a month; then the record is all there is, as before. Kept beside the models: each step would stand in the history otherwise. */
export const TABLES = `do $do$ begin perform pg_advisory_xact_lock(hashtext('editor'));
create schema if not exists editor;
create table if not exists editor.text (id text primary key default replace(gen_random_uuid()::text, '-', ''),
  model text not null, record text not null, field text not null, base text, words text not null default '',
  last int not null default 0, seen timestamptz not null default now(), unique (model, record, field));
alter table editor.text add column if not exists files text[] not null default '{}';
create table if not exists editor.step (text text not null references editor.text on delete cascade, n int not null,
  change text not null, primary key (text, n));
alter table editor.text enable row level security;
alter table editor.step enable row level security;
drop policy if exists project on editor.text;
drop policy if exists project on editor.step;
create policy project on editor.text using ('project' = any (current_setting('app.roles')::text[]));
create policy project on editor.step using ('project' = any (current_setting('app.roles')::text[]));
perform sawhorse.let('usage on schema editor');
perform sawhorse.let('select, update on editor.text');
perform sawhorse.let('select, delete on editor.step');
end $do$`;

export const OPEN = `insert into editor.text (model, record, field) values ($1, $2, $3)
  on conflict (model, record, field) do update set seen = now()`;
export const LOOK = `select id, base, words, last, (select coalesce(json_agg(json_build_object('n', n, 'change', change) order by n), '[]')
  from editor.step where text = t.id) as steps from editor.text t where model = $1 and record = $2 and field = $3`;

/** The row is held until the step stands, so the numbers come in order. */
export const WRITE = `with t as (update editor.text set last = last + 1, seen = now() where model = $1 and record = $2 and field = $3
    and (select coalesce(sum(length(change)), 0) from editor.step where text = id) < 8000000 returning id, last)
  insert into editor.step select id, last, $4 from t returning text as id, n`;
/** What was written elsewhere, once: whoever comes second with the same words changes nothing. */
export const TAKE = `with t as (update editor.text set last = last + 1, words = $3, base = $4
    where id = $1 and words = $5 and base is not distinct from $6 returning id, last)
  insert into editor.step select id, last, $2 from t returning text as id, n`;

/** Somebody who may open this file put it into the text. */
export const SHOWS = `update editor.text set files = array_append(files, $4) where model = $1 and record = $2 and field = $3`;
/** Whether one may open this file. */
export const SEEN = "select id from stored_file where id = $1";

export const HOLD = "select * from editor.text where id = $1 for update";
export const STEPS = "select n, change from editor.step where text = $1 order by n";
export const KEPT = "update editor.text set base = $2, words = $3 where id = $1";
export const SHORTER = "delete from editor.step where text = $1 and n <= $2";
/** Of records that are gone, and of those nobody opened for a month. */
export const TIDY = (table: string): string => `delete from editor.text t where model = $1
  and (not exists (select from "${table}" where id = t.record)
    or seen < now() - interval '30 days' and not exists (select from editor.step where text = t.id))`;
