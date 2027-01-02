import { SawhorseError } from "sawhorse";
import {
  action,
  createMachine,
  field,
  model,
  type Action,
  type Machine,
  type Model,
} from "@sdk-e/sawhorse-core";
import { fieldsOf } from "@sdk-e/sawhorse-core/part";
import type { AddOn } from "sawhorse";
import { spreadsheets, type SpreadsheetOptions } from "../src/index.ts";

/** A club: everybody sees the members and the payments, only Ann sees the notes. */
export const club = () => {
  const member = model({
    name: "member",
    read: "everybody",
    fields: {
      name: field.text().min(2),
      born: field.date().optional(),
      kind: field.choice("full", "half-price").default("full"),
      pays: field.boolean().optional(),
    },
  });
  const payment = model({
    name: "payment",
    read: "everybody",
    fields: {
      member: field.link(member),
      price: field.money("EUR"),
      paidAt: field.time().optional(),
      about: field.text().optional(),
    },
  });
  const note = model({ name: "note", read: "own", fields: { text: field.text() } });
  return { member, payment, note };
};
export interface House {
  machine: Machine;
  models: ReturnType<typeof club>;
  find: (name: string) => Action;
  /** What a browser of this person is told. */
  ask: (
    path: string,
    how?: { who?: string; body?: BodyInit; actions?: string[] },
  ) => Promise<Response>;
  /** Runs this as this person. */
  run: (work: () => Promise<unknown>, who?: string) => Promise<any>;
  close: () => Promise<void>;
}

/** An action that adds one of these, for whoever signed in. */
const add = (of: Model, name: string) =>
  action({
    name,
    roles: ["user"],
    inputSchema: of.schema,
    execute: (input: any) => of.create(input),
  } as never) as unknown as Action;

async function outputOf(machine: Machine, { id }: { id: string }): Promise<any> {
  const { status, trouble, output } = await machine.settled(id);
  if (status === "failed") throw new Error(trouble ?? "");
  return output;
}

/** A project with spreadsheets, put together as the framework does it. */
export async function build(
  options: SpreadsheetOptions = { fill: ["add-member", "add-payment"] },
): Promise<House> {
  const models = club();
  let work: () => Promise<unknown>;
  const run = action({ name: "run", description: "", execute: async () => work() }) as Action;
  const all = new Map<string, Action | Model>();
  for (const one of [
    ...Object.values(models),
    add(models.member, "add-member"),
    add(models.payment, "add-payment"),
    run,
  ])
    all.set(one.name, one as Action);
  const machine = await createMachine({
    database: "memory:",
    find: (name) => all.get(name) as Action,
  });
  const here = {
    machine,
    name: "Club",
    url: "https://club.example",
    things: () => [...all.values()].map((made) => ({ kind: made.kind, name: made.name, made })),
    shown: ({ made }: { made: Model & Action }) => ({
      fields: made.fields ?? fieldsOf(made.inputSchema as never),
    }),
  } as unknown as Parameters<AddOn["begin"]>[0];
  const added = await spreadsheets(options).begin(here);
  for (const one of added.things!) all.set(one.name, one as Action);
  await machine.apply([...all.values()]);
  await added.ready?.();
  machine.work();
  return {
    machine,
    models,
    find: (name) => all.get(name) as Action,
    ask: (path, { who = "ann", body, actions } = {}) =>
      added.answer!(
        new Request(`https://club.example/api/spreadsheets${path}`, {
          ...(body && { method: "POST", body }),
        }),
        whoAsks({ who, actions }) as never,
      ) as Promise<Response>,
    run: async (does, who = "ann") => {
      work = does;
      return outputOf(machine, await machine.start(run, {}, { who }));
    },
    close: async () => void (await machine.close?.()),
  };
}

/** As the framework does it: the key of a program gets in only with a name that the address says. */
const whoAsks =
  ({ who, actions }: { who: string; actions?: string[] | undefined }) =>
  async (...may: string[]) => {
    if (actions && !actions.some((one) => may.includes(one)))
      throw new SawhorseError("forbidden", `This key is not for ${may.join(", ") || "this"}.`);
    return { who, ...(actions && { actions }) };
  };
