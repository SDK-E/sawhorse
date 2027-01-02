// The names a project imports from `sawhorse`. They come from several packages, so that a project installs only one.
// The sentence above each is what an editor shows.
import * as agents from "@sdk-e/sawhorse-agents";
import * as core from "@sdk-e/sawhorse-core";
import * as files from "@sdk-e/sawhorse-files";
import * as messages from "@sdk-e/sawhorse-messages";
import * as accounts from "@sdk-e/sawhorse-people";
import type { z } from "zod";
import * as said from "./say.ts";

// Two copies of the framework in one program don't see each other's things, and nothing else would say why.
const copies = ((globalThis as { sawhorse?: Set<string> }).sawhorse ??= new Set());
if (copies.add(import.meta.url).size === 2)
  console.error(
    `Two copies of sawhorse are at work: ${[...copies].join(" and ")}. An add-on has it under peerDependencies.`,
  );

/** What can be done: by pages, programs, agents. */
export const action: typeof core.action = core.action;
/** Zod itself. */
export { z } from "zod";
/** What only an agent can do. */
export const tool: typeof core.tool = core.tool;
/** Someone who thinks and uses tools. */
export const agent = agents.agent;
/** A tool that reads folders with a `SKILL.md`. */
export const skills = agents.skills;
/** Throw it: its words reach who asked. */
export const SawhorseError = core.SawhorseError;

/** Refuses as `conflict` unless it is so. */
export { ensure } from "@sdk-e/sawhorse-core";
/** What was found, or `not_found`. */
export { ensureFound } from "@sdk-e/sawhorse-core";
/** As `forbidden` unless it is so. */
export { ensureAllowed } from "@sdk-e/sawhorse-core";
/** Refuses what was typed, at its field. */
export { ensureValid } from "@sdk-e/sawhorse-core";
/** The id of who is signed in. */
export { requireUser } from "@sdk-e/sawhorse-core";

/** Something the project remembers: a table with rights and tools. */
export const model: typeof core.model = core.model;
/** The fields of a model. Each is a Zod type. */
export const field = core.field;
/** Inside, the project itself asks: it may do all. */
export const asProject = core.asProject;
/** Takes back a call. */
export const undo = core.undo;
/** Forgets a person, with their records and words. */
export const forget = core.forget;
/** What runs at its time: `schedule: "every monday at 9:30"`. */
export const job: typeof core.job = core.job;
/** What happens once per record, around its date: `date: "starts", before: "1 day"`. */
export const reminder: typeof core.reminder = core.reminder;
/** What happens after a record changed. */
export const listener: typeof core.listener = core.listener;
/** An action that takes days. */
export const workflow: typeof core.workflow = core.workflow;
/** Where a company calls us. */
export const webhook: typeof core.webhook = core.webhook;
/** Refuses what is too often: `ensureLimit(phone, "3 per hour")`. */
export const ensureLimit = core.ensureLimit;
/** One after the other: `await lock(trip)`. */
export const lock = core.lock;
/** Starts an action and doesn't wait. With a `key` only once. */
export const start = core.start;
/** Tells somebody something, where they are. */
export const notify = (to: Told[0], message: Told[1] | (() => Told[1])): Promise<void> =>
  messages.notify(to, said.inEach(message));
/** Your words in the reader's language: `say(words).tooLate`. */
export const say = said.say;
type Told = Parameters<typeof messages.notify>;
/** Who somebody is: `people(who)`, or all with a role: `people({ role: "keeper" })`. Gives `[{ id, name, email, roles }]`. */
export const people: typeof accounts.people = accounts.people;
/** Mails over any mail server: `provider: smtp("smtps://user:password@mail.example")`. */
export const smtp = messages.smtp;
/** Files: `put`, `get` and `remove`. */
export const storage: typeof files.storage = files.storage;
/** Rows from your own tables, as the person who asks. */
export const sql = core.sql;

/** Something that can be done. */
export type Action<I = any, O = any> = core.Action<I, O>;
/** What an action gets beside its input. */
export type Context = core.Context;
/** How an add-on reaches people. */
export type Way = messages.Way;
/** Someone who thinks and uses tools. */
export type Agent = agents.Agent;
/** `"maker/model"`, a model object of the AI SDK, or `"stand-in"`. */
export type LanguageModel = agents.Model;
/** Something the project remembers. */
export type Model<F extends z.ZodRawShape = z.ZodRawShape> = core.Model<F>;
