import {
  createMachine,
  asProject,
  type Action,
  type Machine,
  type Model,
} from "@sdk-e/sawhorse-core";
import { seo, type SeoOptions } from "../src/index.ts";
import type { Host } from "../src/records.ts";

export interface House {
  here: Host;
  machine: Machine;
  /** What stands at this address. */
  read: (path: string) => Promise<{ text: string; type: string | null }>;
  /** Writes as the project. */
  write: (work: () => Promise<unknown>) => Promise<unknown>;
}

/** A project with these models and pages, put together as the framework does it. */
export async function build(
  models: readonly Model[],
  pages: Readonly<Record<string, readonly string[]>>,
  options?: SeoOptions,
): Promise<House> {
  let work: () => Promise<unknown>;
  const run: Action = {
    kind: "action",
    name: "run",
    description: "",
    execute: () => asProject(() => work()),
  } as unknown as Action;
  const all = new Map<string, Action | Model>([...models, run].map((one) => [one.name, one]));
  const machine = await createMachine({
    database: "memory:",
    find: (name) => all.get(name) as Action,
  });
  await machine.apply([...all.values()]);
  machine.work();
  const here = {
    machine,
    name: "Kitchen",
    url: "https://kitchen.example",
    things: () => [...all.values()].map((made) => ({ kind: made.kind, name: made.name, made })),
    pages: () => Object.entries(pages).map(([path, languages]) => ({ path, languages })),
  } as unknown as Host;
  const added = await seo(options).begin(here);
  await added.ready!();
  return {
    here,
    machine,
    read: async (path) => {
      const answer = await added.answer!(
        new Request(`https://kitchen.example${path}`),
        undefined as never,
      );
      return { text: await answer.text(), type: answer.headers.get("content-type") };
    },
    write: async (does) => {
      work = does;
      const { id } = await machine.start(run, {}, { who: "cook" });
      const done = await machine.settled(id);
      if (done.status === "failed") throw new Error(done.trouble ?? "");
      return done.output;
    },
  };
}
