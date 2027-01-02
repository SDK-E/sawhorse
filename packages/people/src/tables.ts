import type { AuthConfig } from "./config.ts";

/** Our own tables beside those of Better Auth, all in the schema `people`. */
export const SETUP = `create schema if not exists people;
create table if not exists people.secret (secret text not null);
insert into people.secret select gen_random_uuid()::text || gen_random_uuid() where not exists (select from people.secret);
create table if not exists people.given (email text not null, role text not null);
create table if not exists people.sent (email text not null, at timestamptz not null default now());
create index if not exists sent_email on people.sent (email, at)`;

/** The roles somebody has now. Core asks before each run and each save. An empty list means that the account is gone or locked. */
const rolesText = ({ organizations, apiKeys }: AuthConfig): string => `
create or replace function sawhorse.roles(who text, agent text default null) returns text[] language sql stable as $$
  select case when who like 'record:%' then sawhorse.key_roles(who, agent) when who is null then '{project}' when who like 'guest:%' then '{guest}' else coalesce((
    select array['user'] || string_to_array(u.role, ',')
      ${organizations ? `|| array(select 'organization:' || r from unnest(string_to_array(m.role, ',')) r)` : ""}
    from people."user" u
      ${organizations ? `left join people.member m on m."userId" = u.id and m."organizationId" = split_part(who, '@', 2)` : ""}
    where u.id = split_part(who, '@', 1) and not (coalesce(u.banned, false) and coalesce(u."banExpires" > now(), true))
      and (strpos(who, '@') = 0 ${organizations ? "or m.id is not null" : ""})
      and (agent is null or agent not like 'key:%' ${
        apiKeys
          ? `or exists (select from people.apikey k where k.id = split_part(substr(agent, 5), '>', 1) and k.enabled and coalesce(k."expiresAt" > now(), true))`
          : ""
      })
  ), '{}') end::text[] $$`;

/** The organization somebody joined last. A new session begins there. */
export const LAST_ORGANIZATION = `select "organizationId" as "activeOrganizationId" from people.member where "userId" = $1 order by "createdAt" desc limit 1`;

/** Ends the old session of a device on which somebody signs in again, and says in which organization it was. */
export const END_OLD_SESSION = `delete from people.session s where token = $1 and "userId" = $2 returning to_jsonb(s)->>'activeOrganizationId' as "activeOrganizationId"`;

/** Who there is: these, all with a role, all of an organization with a role, or whoever has a mail address. Whoever is locked out has no roles, so they aren't among those with one. Nobody, while nobody has signed in yet. The project's own code may ask it. */
export const whoText = (auth?: AuthConfig): string => `
select pg_advisory_xact_lock(7295); create or replace function sawhorse.who_is(ids text[], want text, place text) returns table (id text, name text, email text, roles text[], image text, organization jsonb)
  language plpgsql stable security definer set search_path = pg_catalog as $$ begin
  if to_regclass('people."user"') is null then return; end if;
  if place is not null then ids := array(select m."userId" || '@' || place from people.member m where m."organizationId" = place);
  elsif want like 'mail:%' then ids := array(select u.id from people."user" u where lower(u.email) = lower(substr(want, 6))${auth?.organizations ? ` union all select m."userId" || '@' || m."organizationId" from people.member m join people."user" u on u.id = m."userId" where lower(u.email) = lower(substr(want, 6))` : ""});
  elsif ids is null then ids := array(select u.id from people."user" u where want is null or want = 'user' or want = any(string_to_array(u.role, ','))); end if;
  return query select one, coalesce(nullif(u.name, ''), u.email), u.email, array(select distinct unnest(sawhorse.roles(one))), u.image, ${auth?.organizations ? `(select jsonb_build_object('id', o.id, 'name', o.name, 'image', o.logo) from people.organization o where o.id = split_part(one, '@', 2))` : "null::jsonb"}
    from unnest(ids) with ordinality all_of(one, nth) join people."user" u on u.id = split_part(one, '@', 1) where want is null or want like 'mail:%' or want = any(sawhorse.roles(one)) order by nth;
end $$; revoke all on function sawhorse.who_is(text[], text, text) from public; select sawhorse.let('execute on function sawhorse.who_is(text[], text, text)')`;
export const WHO_IS = "select * from sawhorse.who_is($1, $2, $3)";

/** Counts one more mail to this address, or from this person. Gives how many there were in the last hour. */
export const COUNT_MAIL = `with gone as (delete from people.sent where at < now() - interval '1 hour'), one as (insert into people.sent (email) values (lower($1)))
  select count(*)::int + 1 as many from people.sent where email = lower($1) and at > now() - interval '1 hour'`;

/**
 * What people may, as the configuration says it now. All or nothing, and it fails while a table for it is missing.
 * Its roles go to who is here already. Those it no longer names are taken back, and what an admin gave stays.
 */
export const followText = (auth: AuthConfig = {}): string =>
  `select pg_advisory_xact_lock(7295); ${rolesText(auth)}; create index if not exists user_by_mail on people."user" (lower(email));
  with now as (select key as role, lower(email) as email from jsonb_each('${JSON.stringify(auth.roles ?? {}).replaceAll("'", "''")}'), jsonb_array_elements_text(value) email),
  old as (delete from people.given returning *), new as (insert into people.given (email, role) select email, role from now)
  update people."user" u set role = array_to_string(array(
      select r from unnest(string_to_array(u.role, ',')) r where not exists (select from old where old.email = u.email and old.role = r)
      union select role from now where now.email = u.email), ',')
    where u.email in (select email from old union select email from now)`;
