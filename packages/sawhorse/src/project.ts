import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, join } from "node:path";
import { parseEnv } from "node:util";
import {
  choices,
  missingKeys,
  missingPrices,
  packagesOf,
  useModels,
  type Agent,
  type Model,
} from "@sdk-e/sawhorse-agents";
import { SawhorseError, type Model as Kept } from "@sdk-e/sawhorse-core";
import { missingForAuth } from "@sdk-e/sawhorse-people";
import type { AddOn } from "./add-ons.ts";
import type { Config } from "./config.ts";
import { missingForFiles, storageOf } from "./files.ts";
import { messagesOf } from "./messages.ts";
import { ALONE, type Part, type Thing, type WordsFile } from "./find.ts";

/** The file with the project's one configuration. */
export const CONFIG = "sawhorse.config.ts";
/** What we took from the file ourselves, so that a line somebody removes is forgotten again. */
const fromFile = new Map<string, string | undefined>();

/** The file with the settings. `sawhorse ship` reads those of the live project instead. */
export const envFile = { name: ".env" };

/** Puts the settings of `.env` into `process.env`. What was set outside of the file wins. Called again, it follows what changed. */
export function readEnv(root: string): void {
  const file = join(root, envFile.name);
  const now = existsSync(file) ? parseEnv(readFileSync(file, "utf8")) : {};
  for (const key of fromFile.keys()) if (!(key in now)) delete process.env[key];
  for (const [key, value] of Object.entries(now)) {
    if (process.env[key] !== undefined && !fromFile.has(key)) continue;
    if (value === "") continue; // a line that waits to be filled in
    fromFile.set(key, value);
    process.env[key] = value;
  }
}

/** The address of the project. */
export const urlOf = (port: number): string => process.env["APP_URL"] ?? `http://localhost:${port}`;

/** The configuration with everything that was left out filled in. */
export interface FullConfig extends Config {
  /** The project itself, and those joined to it with `projects`. */
  parts: readonly Part[];
  name: string;
  model: Model;
  port: number;
  /** Those of the project, and the ones that every project has: files, agents and messages. */
  addOns: readonly AddOn[];
  languages: readonly string[];
  /** The files with its words. */
  words: readonly WordsFile[];
}

export function resolveConfig(
  root: string,
  [config = {}, ...inner]: Config[],
  parts = ALONE,
  words: readonly WordsFile[] = [],
): FullConfig {
  const model = (process.env["MODEL"] as Model | undefined) ?? config.model ?? "stand-in";
  useModels({ ...config, model });
  const name = config.name ?? basename(root);
  const port = Number(process.env["PORT"] ?? config.port ?? 3000);
  const own = addOnsOf(config, inner);
  const addOns = [storageOf(root, config), CHOICES, ...own, messagesOf(config)];
  const languages = config.languages ?? [
    ...new Set(["en", ...words.map(({ language }) => language)]),
  ];
  return { ...config, parts, model, name, port, addOns, languages, words };
}

/** In a project with agents, each person can say what an agent may do for them without asking. */
const CHOICES: AddOn = {
  name: "agents",
  begin: ({ things }) => ({
    things: things().some(({ kind }) => kind === "agent") ? choices() : [],
  }),
};

/** The add-ons of the project and of those joined to it. When both have one, the project's own counts. */
function addOnsOf({ addOns = [] }: Config, inner: Config[]): AddOn[] {
  const own = new Set(addOns.map(({ name }) => name));
  const more = inner.flatMap((one) => one.addOns ?? []).filter(({ name }) => !own.has(name));
  const twice = more.find(({ name }, i) => more.findIndex((one) => one.name === name) < i);
  if (!twice) return [...addOns, ...more];
  const words = `Two of the projects bring the add-on ${twice.name}, each set up its own way. Put the one that counts in addOns of ${CONFIG}.`;
  throw new SawhorseError("not_configured", words);
}

/** Where the data is: in development a PostgreSQL inside this process, once it is live what `DATABASE_URL` says. */
export function databaseOf(root: string, dev: boolean): string | undefined {
  return process.env["DATABASE_URL"] ?? (dev ? `file:${join(root, ".sawhorse/data")}` : undefined);
}

const NO_MAIL =
  "No mail leaves yet, so nobody can sign in once it is live. Put mail: { from, provider } in sawhorse.config.ts.";
export const missingMail = ({ mail, auth }: Config): string[] =>
  mail || auth?.providers ? [] : [NO_MAIL];
const lines = (keys: readonly (string | undefined)[], who: string): string[] =>
  [...new Set(keys)]
    .filter((key) => key && !process.env[key])
    .map((key) => `${key} is missing. ${who} needs it. Put it in ${envFile.name}.`);

/** The agents of the project itself, without those that only work for another agent. */
export const ownAgents = (things: readonly Thing[]): Agent[] =>
  things.filter(({ kind }) => kind === "agent").map(({ made }) => made as Agent);

const NO_MODEL =
  'No model is named, so a stand-in answers. Put model: "anthropic/claude-sonnet-5-6" in sawhorse.config.ts.';
/** Only where an agent would ask one. */
export const missingModel = (things: readonly Thing[], { model }: Config): string[] =>
  model === "stand-in" && ownAgents(things).length > 0 ? [NO_MODEL] : [];

/** The settings that a live project can't start without, each with its repair. */
export const missingFor = (things: Thing[], config: Config): string[] => [
  ...ownAgents(things).flatMap(({ name, model }) =>
    lines(missingKeys(model), `The agent "${name}"`),
  ),
  ...missingForFiles(things, config),
  ...(config.addOns ?? []).flatMap(({ name, settings = [] }) =>
    lines(settings, `The add-on ${name}`),
  ),
];

/** Models whose price nobody knows, in agents with a budget: the budget couldn't be kept. */
export const pricesFor = (things: Thing[]): Promise<string[]> => missingPrices(ownAgents(things));

/** What is missing before real people can use it. */
export const notesOn = (things: Thing[], config: Config): string[] => [
  ...missingFor(things, config),
  ...missingForAuth(config.auth),
  ...missingMail(config),
  ...withoutHistory(things),
  ...withoutKeys(things, config),
];
/** `keys: true` alone makes none. */
const withoutKeys = (things: Thing[], { addOns = [] }: Config): string[] =>
  things
    .filter(({ kind, made }) => kind === "model" && (made as Kept).keys)
    .filter(() => !addOns.some(({ name }) => name === "record-keys"))
    .map(({ name }) => `${name} says keys, and nothing makes them: sawhorse docs record-keys.`);
/** Where somebody will ask one day who changed what, a model should know it. */
const withoutHistory = (things: Thing[]): string[] =>
  things
    .filter(({ kind }) => kind === "model")
    .map(({ made }) => made as Kept)
    .filter(({ noHistory, fields }) => noHistory && fields.some(isGrave))
    .map(
      ({ name }) =>
        `${name} says history: false, so nobody can see who changed what, or take it back. That is for measurements and logs, not for money, papers or rights.`,
    );
const isGrave = ({ name, type }: Kept["fields"][number]): boolean =>
  /money|file|image/.test(type) || /role|right|permission/i.test(name);

/** All that keeps it from going live. */
export const missingBefore = async (root: string, things: Thing[], config: Config) => [
  ...missingFor(things, config),
  ...missingForAuth(config.auth),
  ...(config.mail?.provider.missing ? [config.mail.provider.missing] : []),
  ...missingPackages(root, things, config),
  ...(await pricesFor(things)),
];

const howToAdd = (channel: string): string =>
  `pnpm add @sdk-e/sawhorse-chats @chat-adapter/${channel}, and then: pnpm sawhorse docs chats`;

/** Packages that the models and the channels of the agents need and that aren't installed, each with the line that adds it. */
export function missingPackages(root: string, things: Thing[], { addOns = [] }: Config): string[] {
  const { resolve } = createRequire(join(root, "package.json"));
  const agents = ownAgents(things);
  const missing = [
    ...new Set(agents.flatMap(({ model }) => Object.values(packagesOf(model)))),
  ].filter((name) => !resolve.paths(name)!.some((at) => existsSync(join(at, name))));
  const known = new Set(addOns.flatMap(({ channels = [] }) => channels));
  return [
    ...(missing.length > 0 ? [`Packages are missing. Run: pnpm add ${missing.join(" ")}`] : []),
    ...[...new Set(agents.flatMap(({ channels = [] }) => channels))]
      .filter((one) => !known.has(one))
      .map((one) => `Nothing brings ${one} yet, where an agent listens. Run: ${howToAdd(one)}`),
  ];
}
