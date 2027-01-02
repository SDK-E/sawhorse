/**
 * What the database keeps for the search: per record its words, and beside it every word there is, for typing mistakes.
 * It writes them itself, in the transaction that saves the record, so a search never lags behind.
 *
 * The project's own code runs as the role "app" and reaches only its models. It gets no right on these tables: only
 * `hits`, which says numbers of records and no word of them. Who may read which record is decided where they are joined.
 */
export const TABLES = String.raw`
create schema if not exists search;
create table if not exists search.entry (model text, record text, words tsvector not null, sent boolean not null default false,
  primary key (model, record));
create index if not exists entry_words on search.entry using gin (words);
create table if not exists search.word (word text not null, parts text[] not null);
create index if not exists word_word on search.word (word);
create index if not exists word_parts on search.word using gin (parts);
alter table search.entry add column if not exists meant boolean not null default false;
create index if not exists entry_meant on search.entry (model) where not meant;
-- What the pieces of a record mean, as numbers: their signs to choose, all of it to put in order. The signs stand in the index
-- too, so that going through those of a hundred thousand takes some hundredths of a second.
create table if not exists search.meaning (model text, record text, part int, signs bit varying not null, exact real[] not null,
  primary key (model, record, part));
create index if not exists meaning_signs on search.meaning (model) include (record, part, signs);
create table if not exists search.reader (name text primary key);
create table if not exists search.model (name text primary key, fields text[] not null);

-- Small letters without accents, one space between words. Scripts without spaces get one after each sign.
create or replace function search.plain(given text) returns text language sql immutable parallel safe as $$
  select regexp_replace(normalize(regexp_replace(replace(replace(replace(translate(lower(
      regexp_replace(normalize(left(given, 200000), NFKD), '[\u0300-\u036f\u0591-\u05c7\u0610-\u061a\u064b-\u065f\u0670]', '', 'g')
      collate "pg_c_utf8"), 'øłđðħı', 'olddhi'), 'ß', 'ss'), 'æ', 'ae'), 'œ', 'oe'),
    '[^[:alnum:]\u0900-\u109f\u1780-\u17ff]+', ' ', 'g'), NFKC),
    '([\u0e00-\u0eff\u1000-\u109f\u1780-\u17ff\u3040-\u30ff\u3400-\u9fff])', ' \1 ', 'g') $$;

-- Of a link in a formatted text its words count, not where it leads.
create or replace function search.text(given jsonb) returns text language sql immutable parallel safe as $$
  select string_agg(regexp_replace(one #>> '{}', '\]\([^()\s]*\)', '] ', 'g'), ' ') from jsonb_path_query(given, 'strict $.**') one where jsonb_typeof(one) in ('string', 'number') $$;

-- The first field is what the record is called, and weighs most.
create or replace function search.words(given jsonb, fields text[]) returns tsvector language sql immutable parallel safe as $$
  select setweight(to_tsvector('simple', coalesce(search.plain(search.text(given -> fields[1])), '')), 'A') || setweight(to_tsvector('simple',
    coalesce((select string_agg(search.plain(search.text(given -> f)), ' ') from unnest(fields[2:]) f), '')), 'C') $$;

create or replace function search.parts(word text) returns text[] language sql immutable parallel safe as $$
  select array(select distinct substr('  ' || word || ' ', n, 3) from generate_series(1, length(word) + 1) n) $$;

-- No word is unique here: else two that save the same new word would wait for each other.
create or replace function search.learn(given tsvector) returns void language sql as $$
  insert into search.word select lexeme, search.parts(lexeme) from unnest(given)
    where length(lexeme) between 4 and 40 and lexeme !~ '^\d+$' and not exists (select from search.word where word = lexeme) $$;

create or replace function search.keep() returns trigger language plpgsql security definer set search_path = pg_catalog as $$
declare fresh tsvector; begin
  if tg_op = 'DELETE' then
    update search.entry set words = '', sent = false, meant = false where model = tg_table_name and record = old.id;
    return null;
  end if;
  fresh := search.words(to_jsonb(new), tg_argv[0:]);
  insert into search.entry values (tg_table_name, new.id, fresh) on conflict (model, record)
    do update set words = fresh, sent = false, meant = false where entry.words is distinct from fresh;
  if found then perform search.learn(fresh); end if;
  return null;
end $$;

-- Begins with a model, or again when other fields count.
create or replace function search.follow(called text, wanted text[]) returns void language plpgsql as $$ begin
  if exists (select from search.model where name = called and fields = wanted) then return; end if;
  execute format('drop trigger if exists search on %I', called);
  execute format('create trigger search after insert or update or delete on %I for each row execute function search.keep(%s)',
    called, (select string_agg(quote_literal(f), ', ') from unnest(wanted) f));
  execute format('insert into search.entry select %L, id, search.words(to_jsonb(t), $1) from %I t on conflict (model, record) do update set words = excluded.words, sent = false, meant = false', called, called) using wanted;
  perform search.learn(words) from search.entry where model = called;
  insert into search.model values (called, wanted) on conflict (name) do update set fields = wanted;
end $$;

-- Words that look like this one. For whoever searches they are only another way to find, and are never shown.
create or replace function search.near(given text) returns setof text language sql stable security definer set search_path = pg_catalog as $$
  select word from search.word, (select search.parts(given) as mine) m
    where parts && mine and length(word) >= length(given) - 2 and word <> given
    group by word order by max(cardinality(array(select unnest(parts) intersect select unnest(mine)))) desc, length(word) limit 40 $$;

-- Another model means something else by the same numbers: then all is read again.
create or replace function search.reads(called text) returns void language plpgsql as $$ begin
  if exists (select from search.reader where name = called) then return; end if;
  truncate search.meaning, search.reader;
  update search.entry set meant = false where meant;
  insert into search.reader values (called);
end $$;

create or replace function search.close(asked bit varying, models text[], far int)
  returns table (model text, record text, part int, place bigint) language sql stable security definer set search_path = pg_catalog as $$
  select one.*, row_number() over () from (select m.model, m.record, m.part from search.meaning m
    where m.model = any (models) and length(signs) = length(asked) order by bit_count(signs # asked), m.record, m.part limit far) one $$;

-- Of each record the piece that is closest.
create or replace function search.closest(models text[], records text[], parts int[], asked real[])
  returns table (model text, record text, part int, near float) language sql stable security definer set search_path = pg_catalog as $$
  select distinct on (m.model, m.record) m.model, m.record, m.part, (select sum(a * b) from unnest(exact, asked) both_of (a, b)) as near
    from search.meaning m join unnest(models, records, parts) w (model, record, part) using (model, record, part) order by 1, 2, 4 desc $$;

-- Rare words weigh more, a record with more of the words does, and what was typed weighs more than what only looks like it.
create or replace function search.hits(exact text[], loose text[], models text[], every_word boolean)
  returns table (model text, record text, rank float) language sql stable security definer set search_path = pg_catalog as $$
  with one as (
    select e.model, e.record, n, count(*) over (partition by n) as many,
      ts_rank('{0.1,0.4,0.4,1}', words, both_ways, 1) * case when words @@ to_tsquery('simple', exact[n]) then 1 else 0.3 end as fits
    from generate_subscripts(exact, 1) n, to_tsquery('simple', loose[n]) both_ways, search.entry e
    where words @@ both_ways and e.model = any (models))
  select model, record, sum(fits / ln(2 + many)) * count(*) ^ 2 from one group by 1, 2 having not every_word or count(*) = cardinality(exact) $$;

revoke all on all functions in schema search from public;
perform sawhorse.let('usage on schema search');
perform sawhorse.let('execute on function search.plain(text), search.near(text), search.hits(text[], text[], text[], boolean), search.close(bit varying, text[], int), search.closest(text[], text[], int[], real[])');`;
