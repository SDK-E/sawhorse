import { action, field, model, notify, z, type Action, type Model } from "sawhorse";
import { fail } from "./ask.ts";
import { home, open, seal } from "./home.ts";
import type { Service } from "./service.ts";

/** Where people link accounts, until the project has a page of its own there. */
export const PAGE = "/accounts";
const fields = {
  service: field.text(),
  account: field.text(),
  /** What the service calls it when it sends a message. */
  number: field.text(),
  by: field.person(),
  trouble: field.text().optional(),
};
/** Which accounts are linked. What opens them isn't in here: nobody can read that, whatever their role. */
export const linkedAccount: Model<typeof fields> = model({
  name: "linked-account",
  description: "An account at an outside service that somebody linked",
  fields,
  // An organization owns its link as "@acme": its members see that one, and not what others linked for themselves.
  read: ["own", "sql:owner = '@' || nullif(current_setting('app.org', true), '')"],
  write: "role:project",
  unique: [["service", "owner"]],
});

export const TABLES = `
create schema if not exists integrations;
create table if not exists integrations.key (link text primary key, sealed text not null, version uuid not null default gen_random_uuid(),
  runs_out timestamptz, busy timestamptz, rest timestamptz);
create or replace function integrations.gone() returns trigger language plpgsql security definer set search_path = pg_catalog as $$ begin
  delete from integrations.key where link = old.id; return null;
end $$;
create or replace trigger integrations_gone after delete on linked_account for each row execute function integrations.gone();`;

export interface Keys {
  access: string;
  refresh?: string | undefined;
}
/** Fresh from the service, with the seconds they are good for. */
export type Got = Keys & { seconds?: number | undefined };
/** A link with its keys, as they are at this moment. */
export interface Link {
  id: string;
  service: Service;
  owner: string;
  keys: Keys;
  /** Another one each time the keys are. */
  version: string;
  /** They have run out, or will in a minute. */
  old: boolean;
  /** For how long the service wants to be left alone, in milliseconds. */
  rest: number;
}
type Row = Omit<Link, "keys" | "service"> & { sealed: string | null };

const LINK = `select a.id, a.owner, k.sealed, k.version, coalesce(k.runs_out < now() + interval '1 minute', false) as old,
    greatest(0, extract(epoch from k.rest - now()) * 1000)::int as rest
  from linked_account a left join integrations.key k on k.link = a.id where a.service = $1 and a.owner = $2`;

/** The link of somebody. Without one it says where to link. */
export async function linkOf(service: Service, owner: string): Promise<Link> {
  const { name, title } = service;
  const [row] = await home().machine.rows<Row>(LINK, [name, owner]);
  const keys = row?.sealed ? await open<Keys>(row.id, row.sealed) : undefined;
  if (row && keys) return { ...row, service, keys };
  if (row) throw fail("link_again", `The link to ${title} has ended. Link it again: ${PAGE}`, 409);
  throw fail("not_linked", `Link an account at ${title} first: ${PAGE}`, 409);
}

/** Puts keys away. */
export async function keep(id: string, { seconds, ...keys }: Got) {
  await home().machine.rows(
    `insert into integrations.key (link, sealed, runs_out) values ($1, $2, now() + $3::float * interval '1 second')
     on conflict (link) do update set sealed = excluded.sealed, runs_out = excluded.runs_out, version = excluded.version, busy = null, rest = null`,
    [id, await seal(id, keys), seconds ?? null],
  );
}

/** Writes down who linked what, that it has ended over there, or that it is no more. What goes in is kept for ever, so no key is in it. */
export const note: Action = action({
  name: "integrations-note",
  inputSchema: z.object({
    service: z.string(),
    owner: z.string(),
    title: z.string(),
    about: z.object({ account: z.string(), number: z.string(), by: z.string() }).optional(),
    trouble: z.string().optional(),
  }),
  execute: async ({ service, owner, title, about, trouble }) => {
    const [one] = await linkedAccount.list({ where: { service, owner } });
    if (about && !one) return (await linkedAccount.create({ ...about, service, owner })).id;
    if (!one) return null;
    if (!about && !trouble) return linkedAccount.remove(one.id);
    const { by, id } = await linkedAccount.change(one.id, { ...about, trouble: trouble ?? null });
    if (trouble)
      await notify(by, {
        title: `Link ${title} again`,
        text: `${title} doesn't let us in any more. Until you link it again, nothing goes there and nothing comes from there.`,
        url: PAGE,
        kind: "linked-account",
        about: `linked-account-${id}`,
      });
    return id;
  },
});
