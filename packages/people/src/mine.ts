import type { Machine } from "@sdk-e/sawhorse-core";
import { SawhorseError } from "@sdk-e/sawhorse-core";
import { poolOf } from "@sdk-e/sawhorse-core/part";
import type { AuthConfig } from "./config.ts";

/** What needs a sign-in of the last ten minutes, below /api/auth/. */
export const FRESH_ONLY = /^(passkey\/generate-register-options|api-key\/create|copy|forget-me)$/;

/** The organizations somebody is in. `last`: nobody else is in it. `only`: nobody else owns it. */
const MEMBERSHIPS = `select o.id, o.name, others.many = 0 as last, 'owner' = any(string_to_array(m.role, ',')) and others.owners = 0 as only
  from people.member m join people.organization o on o.id = m."organizationId",
  lateral (select count(*) as many, count(*) filter (where 'owner' = any(string_to_array(role, ','))) as owners
    from people.member where "organizationId" = o.id and "userId" <> $1) others where m."userId" = $1`;
type Place = { id: string; name: string; last: boolean; only: boolean };
const membershipsOf = async (machine: Machine, id: string, { organizations }: AuthConfig) =>
  organizations ? machine.rows<Place>(MEMBERSHIPS, [id]) : [];

/** A copy of everything the project keeps about somebody, for them to download. */
export async function copyOf(machine: Machine, id: string, auth: AuthConfig): Promise<Response> {
  const memberships = await membershipsOf(machine, id, auth);
  const [row] = await machine.rows<{ person: object; all: object }>(
    `select sawhorse.copy_of($2) as all, (select jsonb_build_object('name', name, 'email', email, 'image', image, 'since', "createdAt",
      'devices', (select jsonb_agg(jsonb_build_object('at', "createdAt", 'address', "ipAddress", 'browser', "userAgent")) from people.session where "userId" = u.id))
      from people."user" u where id = $1) as person`,
    [id, [id, ...memberships.map((place) => `${id}@${place.id}`)]],
  );
  const organizations = memberships.map(({ name }) => name);
  return Response.json({ person: row!.person, organizations, ...row!.all });
}

/** Removes an account and all its records. What the person did in an organization stays there, without their name. */
export async function forgetMe(machine: Machine, id: string, auth: AuthConfig): Promise<Response> {
  const memberships = await membershipsOf(machine, id, auth);
  const needed = memberships.find(({ only, last }) => only && !last);
  if (needed)
    throw new SawhorseError(
      "conflict",
      `Only you own ${needed.name}. Make somebody else its owner first.`,
    );
  const alone = memberships.filter(({ last }) => last).map((place) => place.id);
  const client = await poolOf(machine).connect();
  try {
    await client.query("begin");
    await client.query(
      "select set_config('app.who', '', true), set_config('app.roles', '{project}', true), set_config('app.call', '0', true)",
    );
    await client.query("select sawhorse.forget($1)", [[id, ...alone]]);
    if (auth.organizations)
      await client.query("delete from people.organization where id = any($1)", [alone]);
    if (auth.apiKeys)
      await client.query(`delete from people.apikey where "referenceId" = $1`, [id]);
    await client.query(`delete from people."user" where id = $1`, [id]);
    await client.query("commit");
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
  return Response.json({ forgotten: true });
}
