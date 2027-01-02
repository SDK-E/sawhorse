import { createMachine, type Action, type Model } from "@sdk-e/sawhorse-core";
import { fieldsOf, wordsOf } from "@sdk-e/sawhorse-core/part";
import { SawhorseError, type AddOn } from "sawhorse";
import { settings, type SettingsOptions } from "../src/index.ts";

type Here = Parameters<AddOn["begin"]>[0];

/** Whoever begins with "boss" is an admin; "owner" may say yes. A mail address is the name with the house behind it. */
const PEOPLE = `
create schema if not exists people;
create table if not exists people."user" (id text primary key, email text);
create table if not exists people.organization (id text primary key, name text);
insert into people."user" select n, n || '@house.example' from unnest(array['boss', 'boss2', 'ana', 'ben']) n on conflict do nothing;
insert into people.organization values ('acme', 'Acme Ltd') on conflict do nothing;
create or replace function sawhorse.roles(who text, agent text default null) returns text[] language sql stable as $$
  select case when who is null then '{project}' when who like 'boss%' then '{user,admin}' when who = 'owner' then '{user,owner}'
    when who like 'guest:%' then '{guest}' else '{user}' end::text[] $$;`;

/** A project with settings, put together as the framework does it. */
export async function build(
  all: Record<string, unknown>,
  {
    database = "file:",
    works = true,
    dev = false,
    ...options
  }: SettingsOptions & { database?: string; works?: boolean; dev?: boolean } = {},
) {
  const known = new Map<string, Action | Model>();
  const machine = await createMachine({ database, find: (name) => known.get(name) as Action });
  for (const text of PEOPLE.split(/;\n(?=create|insert)/)) await machine.rows(text);
  const added = await settings(all, options).begin({
    machine,
    having: async (role: string) => (role === "admin" ? ["boss", "boss2"] : []),
    ...(dev && { show: () => {} }),
    emailOf: async (who: string) => `${who.split("@")[0]}@house.example`,
    shown: ({ name, made }: { name: string; made: Action }) => ({
      title: wordsOf(name),
      fields: fieldsOf(made.inputSchema),
    }),
  } as unknown as Here);
  for (const one of added.things!) known.set(one.name, one as Action | Model);
  await machine.apply([...known.values()]);
  if (works) machine.work();
  const press = async (name: string, input: unknown, who: string | null = "boss") =>
    machine.settled((await machine.start(known.get(name) as Action, input, { who })).id);
  return {
    machine,
    press,
    /** Changes one, and gives the id of the change. */
    set: async (setting: string, value: unknown, more: object = {}, who?: string) => {
      const { status, output, trouble } = await press(
        "setting-set",
        { setting, value, reason: "a test", ...more },
        who,
      );
      if (status !== "done") throw new SawhorseError("invalid_input", trouble ?? status);
      return output as string;
    },
    /** What an address of ours says to somebody. */
    visit: async (path: string, who = "boss"): Promise<any> =>
      (
        await added.answer!(
          new Request(`https://house.example/api/settings/${path}`),
          async () => ({ who }) as never,
        )
      ).json(),
  };
}

export async function until(look: () => unknown, ms = 5000): Promise<number> {
  const begun = Date.now();
  while (!(await look())) {
    if (Date.now() - begun > ms) throw new Error(`It never came: ${look}`);
    await new Promise((go) => setTimeout(go, 5));
  }
  return Date.now() - begun;
}
