import { createServer, type IncomingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";
import { createMachine, field, model, type Action, type Model } from "@sdk-e/sawhorse-core";
import { Webhook } from "standardwebhooks";
import type { AddOn } from "sawhorse";
import { outgoingWebhooks, type OutgoingWebhooksOptions } from "../src/index.ts";

type Here = Parameters<AddOn["begin"]>[0];
export const order = model({
  name: "order",
  fields: {
    thing: field.text(),
    status: field.choice("open", "paid").default("open"),
    buyer: field.text().optional(),
  },
  write: ["own", "role:clerk"],
});

/** What the framework tells an add-on of a thing: its name and kind, and beside them the thing itself. */
const about = ({ name, kind }: Action | Model) => ({ name, kind });

/** A project with outgoing webhooks, put together as the framework does it. `boss` is a clerk and sees every order. */
export async function build(options: OutgoingWebhooksOptions) {
  const known = new Map<string, Action | Model>([[order.name, order]]);
  const machine = await createMachine({
    database: "file:",
    find: (name) => known.get(name) as Action,
  });
  await machine.rows(`create or replace function sawhorse.roles(who text, agent text default null)
    returns text[] language sql stable as $$ select case when who is null then '{project}'
    when who = 'boss' then '{user,clerk}' else '{user}' end::text[] $$`);
  const shown: string[] = [];
  const here = {
    machine,
    name: "Shop",
    url: "https://shop.example",
    things: () => [...known.values()].map((made) => ({ ...about(made), made })),
    show: (what: string) => void shown.push(what),
  };
  const added = await outgoingWebhooks(options).begin(here as unknown as Here);
  for (const one of added.things!) known.set(one.name, one);
  const told: { to: string; title: string }[] = [];
  known.set("notify", {
    name: "notify",
    kind: "action",
    execute: async (one: { to: string; title: string }) => void told.push(one),
  } as unknown as Action);
  await machine.apply([...known.values()]);
  machine.work();
  return { shown, told, ...handsOn(machine, known, added.answer!) };
}

/** What a test does with it. */
function handsOn(
  machine: Awaited<ReturnType<typeof createMachine>>,
  known: Map<string, Action | Model>,
  answer: NonNullable<Awaited<ReturnType<AddOn["begin"]>>["answer"]>,
) {
  let n = 0;
  const press = async (made: string | Action, input: unknown, who: string | null = "ana") => {
    const action = typeof made === "string" ? (known.get(made) as Action) : made;
    const { output, trouble } = await machine.settled(
      (await machine.start(action, input, { who })).id,
    );
    if (trouble) throw new Error(trouble);
    return output as any;
  };
  return {
    machine,
    press,
    visit: async (path: string, who = "ana"): Promise<any> =>
      (
        await answer(
          new Request(`https://shop.example/api/outgoing-webhooks${path}`),
          async () => ({ who }) as never,
        )
      ).json(),
    run: (execute: () => unknown, who: string | null = "ana") => {
      const made = { name: `work-${++n}`, kind: "action", execute } as unknown as Action;
      known.set(made.name, made);
      return press(made, null, who);
    },
  };
}
export type Shop = Awaited<ReturnType<typeof build>>;

/** Another program, which looks whether a letter is real as the open standard says. */
export async function listener() {
  const heard: { headers: IncomingHttpHeaders; body: string; path: string }[] = [];
  const state = { status: 200, headers: {} as Record<string, string> };
  const server = createServer(async (request, response) => {
    let body = "";
    for await (const piece of request) body += piece;
    heard.push({ headers: request.headers, body, path: request.url! });
    response.writeHead(state.status, state.headers).end("thanks");
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  return {
    heard,
    state,
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    /** What a letter says, once its signature was looked at. */
    read: (one: (typeof heard)[number], secret: string) =>
      new Webhook(secret).verify(one.body, one.headers as Record<string, string>) as any,
    close: () => server.close(),
  };
}

export async function until(look: () => unknown, ms = 8000): Promise<void> {
  const end = Date.now() + ms;
  while (!(await look())) {
    if (Date.now() > end) throw new Error(`waited in vain for ${look}`);
    await new Promise((done) => setTimeout(done, 30));
  }
}
