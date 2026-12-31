import { createMachine, type Action } from "@sdk-e/sawhorse-core";
import { action, type AddOn, type Context, z } from "sawhorse";
import { integrations } from "../src/index.ts";

/** "ana@acme" is somebody at Acme, "olga@acme" its owner, "boss" an admin. */
const PEOPLE = `
create or replace function sawhorse.roles(who text, agent text default null) returns text[] language sql stable as $$
  select case when who is null then '{project}' when who like 'boss%' then '{user,admin}'
    when who like 'olga@%' then '{user,organization:owner}' when who like 'guest:%' then '{guest}' else '{user}' end::text[] $$;`;

/** A project with these services, put together as the framework does it. */
export async function build(services: Record<string, unknown>) {
  const told: { to: string; title: string }[] = [];
  const todo: ((context: Context) => unknown)[] = [];
  const does = action({
    name: "does",
    inputSchema: z.object({ n: z.number() }),
    execute: ({ n }, context): unknown => todo[n]!(context),
  });
  const notify = action({ name: "notify", execute: (one: any) => void told.push(one) });
  const all = new Map<string, Action>([does, notify].map((one) => [one.name, one as Action]));
  const machine = await createMachine({ database: "file:", find: (name) => all.get(name) });
  await machine.rows(PEOPLE);
  const added = await integrations(services).begin({
    machine,
    url: "https://house.example",
    show: () => {},
  } as unknown as Parameters<AddOn["begin"]>[0]);
  for (const one of added.things!) all.set(one.name, one as Action);
  await machine.apply(added.things as Action[]);
  await added.ready!();
  machine.work();
  /** Does something as somebody. What it throws comes out with its code in front. */
  const as = async <T>(who: string | null, work: (context: Context) => T): Promise<Awaited<T>> => {
    const n = todo.push(work) - 1;
    const call = await machine.settled((await machine.start(does as Action, { n }, { who })).id);
    if (call.status !== "done")
      throw new Error(`${(call.output as { code?: string } | null)?.code} ${call.trouble}`);
    return call.output as Awaited<T>;
  };
  const visit = async (who: string | null, path: string, body?: object): Promise<Response> => {
    const how = body && { method: "POST", body: JSON.stringify(body) };
    const request = new Request(`https://house.example/api/integrations${path}`, how);
    try {
      return await added.answer!(request, async () => ({ who, agent: undefined }) as never);
    } catch (error) {
      return (error as { toResponse(): Response }).toResponse();
    }
  };
  /** What a service sends: true when it was taken. */
  const hear = async (name: string, body: string, headers: Record<string, string> = {}) => {
    const hook = all.get(name) as Action & { verify: (letter: object) => boolean };
    if (!hook.verify({ body, headers: new Headers(headers) })) return false;
    const call = await machine.start(hook, JSON.parse(body), { who: null, key: body });
    await machine.settled(call.id);
    return true;
  };
  return { machine, as, visit, hear, told };
}
export async function until(good: () => boolean): Promise<void> {
  for (let n = 0; n < 200 && !good(); n++) await new Promise((next) => setTimeout(next, 20));
  if (!good()) throw new Error("It never came.");
}
