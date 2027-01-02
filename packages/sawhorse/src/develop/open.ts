import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createMachine } from "@sdk-e/sawhorse-core";
import { createServer, doable } from "@sdk-e/sawhorse-core/http";
import type { Agent } from "@sdk-e/sawhorse-agents";
import { answerMcp } from "@sdk-e/sawhorse-agents/mcp";
import { withAddOns, type Host } from "../add-ons.ts";
import type { OutgoingMail } from "../config.ts";
import { thingsIn, type Modules, type Part, type Thing } from "../find.ts";
import type { Loaded } from "../load.ts";
import { sayIn } from "../html.ts";
import { peopleOf } from "../people.ts";
import { resolveConfig } from "../project.ts";
import { JUDGE } from "./evaluate.ts";
import { answersFor } from "./fake.ts";
import { FREE, setStage, type Stage } from "./stage.ts";

/** The project as it was read. */
export interface Opened extends Pick<Loaded, "configs"> {
  name: string;
  things: Thing[];
  parts: readonly Part[];
  /** The model that stands in for all of the project's. */
  model?: string | undefined;
  /** How long something may be at work, in milliseconds. */
  patience?: number;
}
const sent: OutgoingMail[] = [];
const provider = async (mail: OutgoingMail) => sent.push(mail);
/** The mails that left since this file began, the last one last. */
export const mails = (): readonly OutgoingMail[] => sent;

/** The agents, also those that are only a tool of another. */
export function agentsIn(things: readonly Thing[]): Agent[] {
  const all = things.map(({ made }) => made).filter(({ kind }) => kind === "agent") as Agent[];
  for (const { tools } of all)
    for (const tool of Object.values(tools))
      if (tool.kind === "agent" && !all.includes(tool as Agent)) all.push(tool as Agent);
  return all;
}

/** The code in the last mail to somebody. The mail is taken out of the list, so that a test only sees its own. */
const codeFor = (email: string): string | undefined => {
  const last = sent.findLastIndex(({ to }) => to === email);
  if (last < 0) return undefined;
  return /\d{6}/.exec(sent.splice(last, 1)[0]!.subject)?.[0];
};
/** Things of ours that a project under test has besides its own. */
const OURS = [FREE, JUDGE];
const nothing = async (): Promise<void> => {};

/** Opens the project for a test file, with stand-ins for all models: a test costs nothing and ends the same each time. */
export const openTests = ({ modules, ...opened }: Omit<Opened, "things"> & { modules: Modules }) =>
  open({ ...opened, things: thingsIn(modules), model: "stand-in" });

/** Starts the whole project, without its pages, on a database in memory. Gives the function that ends it. */
export function open(opened: Opened): () => Promise<void> {
  let ends = nothing;
  setStage(async (): Promise<Stage> => {
    const folder = mkdtempSync(join(tmpdir(), "sawhorse-"));
    const { model, things: own, patience } = opened;
    if (model) process.env["MODEL"] = model;
    if (model) for (const one of agentsIn(own)) if (one.model) answersFor(one, model);
    const [first, ...inner] = opened.configs;
    const mine = { ...first, name: opened.name, mail: { from: "test@localhost", provider } };
    const config = resolveConfig(folder, [mine, ...inner], opened.parts);
    const machine = await createMachine({
      database: "memory:",
      zone: config.timeZone,
      find: (one) => OURS.find(({ name }) => name === one) ?? doable(whole.things, one),
    });
    const people = await peopleOf(machine, config);
    // Mails are kept to be looked at. All other add-ons only show what would leave.
    const addOns = config.addOns.map(({ begin, ...one }) => ({
      ...one,
      begin: (here: Host) => begin(one.name === "messages" ? { ...here, show: undefined } : here),
    }));
    const whole = await withAddOns(machine, { ...config, addOns }, own, people, { show: nothing });
    await whole.apply();
    const app = createServer({
      machine,
      mcp: answerMcp,
      say: sayIn(config.languages),
      whoAsks: people.whoAsks,
      auth: people.handler,
      dev: false,
      project: () => ({ name: config.name, things: whole.things, notes: [] }),
      page: () => undefined,
    });
    whole.before.all("*", ({ req }) => app.fetch(req.raw));
    machine.work();
    ends = async () => {
      await machine.close();
      rmSync(folder, { recursive: true, force: true });
    };
    const { whoAsks } = people;
    const things = () => whole.things;
    const answer = whole.before.fetch;
    return { machine, whoAsks, codeFor, things, answer, passing: true, patience };
  });
  return () => ends();
}
