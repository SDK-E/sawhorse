import { SawhorseError } from "sawhorse";
import { mkdtempSync } from "node:fs";
import { createMachine, type Action, type Asker, type Model } from "@sdk-e/sawhorse-core";
import { createFiles } from "@sdk-e/sawhorse-files";
import { action, type AddOn, z } from "sawhorse";
import { search, type SearchOptions } from "../src/index.ts";

/** "boss" is an admin. "ana@acme" is somebody at Acme. */
const PEOPLE = `
create or replace function sawhorse.roles(who text, agent text default null) returns text[] language sql stable as $$
  select case when who is null then '{project}' when who like 'boss%' then '{user,admin}'
    when who like 'guest:%' then '{guest}' else '{user}' end::text[] $$;`;

/** A project with a search, put together as the framework does it. */
export async function build(models: Model[], options: SearchOptions = {}, database = "file:") {
  /** Does something as somebody. */
  const does = action({
    name: "does",
    inputSchema: z.object({ n: z.number() }),
    execute: ({ n }): unknown => todo[n]!(),
  });
  const todo: (() => unknown)[] = [];
  let added: Awaited<ReturnType<AddOn["begin"]>> | undefined;
  const machine = await createMachine({
    database,
    find: (name) => (added?.things?.find((one) => one.name === name) ?? does) as Action,
  });
  await machine.rows(PEOPLE);
  const things = models.map((made) => ({ kind: "model", name: made.name, made }));
  added = await search(options).begin({
    machine,
    things: () => things,
  } as unknown as Parameters<AddOn["begin"]>[0]);
  const files = createFiles({ machine, models: () => models, place: mkdtempSync("/tmp/files-") });
  await machine.apply([...files.models, ...models]);
  await files.guard();
  await added.ready!();
  machine.work();
  const as = async <T>(who: string | null, work: () => T): Promise<Awaited<T>> => {
    const n = todo.push(work) - 1;
    const { output, trouble, status } = await machine.settled(
      (await machine.start(does as Action, { n }, { who })).id,
    );
    if (status !== "done") throw new Error(trouble ?? status);
    return output as Awaited<T>;
  };
  const visit = async (
    query: string,
    by: Partial<Omit<Asker, "agent">> & { agent?: string } & { actions?: string[] },
  ): Promise<any> => {
    const request = new Request(`https://house.example/api/search?${query}`);
    return (await added.answer!(request, whoAsks(by)))!.json();
  };
  /** Runs one of its jobs now. */
  const run = async (name: string): Promise<void> => {
    const job = added.things!.find((one) => one.name === name) as Action;
    await job.execute({} as never, {} as never);
  };
  return { machine, as, visit, run };
}

/** As the framework does it: the key of a program gets in only with a name that the address says. */
const whoAsks = (by: { actions?: string[] }) =>
  (async (...may: string[]) => {
    if (by.actions && !by.actions.some((one) => may.includes(one)))
      throw new SawhorseError("forbidden", `This key is not for ${may.join(", ") || "this"}.`);
    return { roles: [], who: null, ...by };
  }) as never;
