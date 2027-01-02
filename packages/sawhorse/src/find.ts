import { existsSync, globSync, readdirSync } from "node:fs";
import { join, parse, relative } from "node:path";
import type { Agent } from "@sdk-e/sawhorse-agents";
import type { Config } from "./config.ts";
import type { WordsSource } from "./words.ts";
import { SawhorseError, type Action, type Model } from "@sdk-e/sawhorse-core";
import { fieldsOf, wordsOf, type Field } from "@sdk-e/sawhorse-core/part";
import type { Thing as Known } from "@sdk-e/sawhorse-core/http";

/** Each folder of `src`, and the kind of thing that belongs there. */
const FOLDERS: Readonly<Record<string, string>> = {
  agents: "agent",
  tools: "tool",
  actions: "action",
  models: "model",
  jobs: "job",
  listeners: "listener",
  workflows: "workflow",
  webhooks: "webhook",
};
const IN_FOLDER = new RegExp(`^(?:.*/)?src/(${Object.keys(FOLDERS).join("|")})/`);
const isCode = /(?<!\.(?:d|test))\.tsx?$/;
/** A page may also be a text, in Markdown. */
const isPage = /(?<!\.(?:d|test))\.(?:tsx?|md)$/;

/** Something the framework found in the project: an action, an agent, a model and so on. */
export interface Thing extends Known {
  /** The name its file exports it under. */
  exported: string;
  /** Set when it was found inside something else: the tools of an agent, or of a model. */
  inside?: string;
}
/** The modules of the project, by file. */
export type Modules = Readonly<Record<string, Record<string, unknown>>>;

const filesIn = (folder: string, which = isCode): string[] => {
  try {
    return readdirSync(folder, { recursive: true, encoding: "utf8" })
      .filter((file) => which.test(file))
      .map((file) => join(folder, file));
  } catch {
    return []; // a folder one doesn't need isn't there
  }
};
const inRoot = (root: string) => (file: string) => relative(root, file).replaceAll("\\", "/");

/** The project itself, or one joined to it with `projects`. */
export interface Part {
  /** In front of its addresses: `/shop`. Nothing for the project itself. */
  at: string;
  /** Its folder, as seen from the project: `../shop/`. */
  dir: string;
}
/** A project with no others joined to it. */
export const ALONE: readonly Part[] = [{ at: "", dir: "" }];

/** The files whose code runs on the server. */
export const filesOf = (root: string, { dir }: Part): string[] =>
  Object.keys(FOLDERS)
    .flatMap((folder) => filesIn(join(root, dir, "src", folder)))
    .map(inRoot(root))
    .toSorted();

/** The project whose `src` a file lies in. */
export const partOf = (file: string, parts: readonly Part[]): Part | undefined =>
  parts.find(({ dir }) => file.startsWith(`${dir}src/`));

/** Whether this file is the server's: a page that imports it gets names and fields, never code. */
export const isServerFile = (file: string, parts = ALONE): boolean =>
  !!partOf(file, parts) && isCode.test(file) && IN_FOLDER.test(file);

/** A file of words: `src/words/fr.ts`, or `fr.json` with whole sentences. */
export interface WordsFile extends Omit<WordsSource, "load"> {
  file: string;
}
const OURS = join(import.meta.dirname, "../words");
/** The files with words: ours first, then those of add-ons, then the project's own, so that later ones win. */
export function wordFilesOf(
  root: string,
  parts: readonly Part[],
  { languages, addOns = [] }: Config,
) {
  const own = parts.flatMap(({ dir, at }) =>
    globSync("**/*.{ts,json}", { cwd: join(root, dir, "src/words") }).map((one): WordsFile => {
      const { dir: folder, name: language, ext } = parse(join(dir, "src/words", one));
      const file = join(root, folder, language + ext);
      return { language, file, at, folder: ext === ".ts" ? folder : undefined };
    }),
  );
  const ours = new Set(languages ?? own.map(({ language }) => language));
  const folders = [OURS, ...addOns.flatMap(({ words = [] }) => words)];
  return folders
    .flatMap((folder) =>
      [...ours].map((language) => ({ language, file: join(folder, `${language}.json`) })),
    )
    .filter(({ file }): boolean => existsSync(file))
    .concat(own);
}

/** `src/pages/layout.tsx` stands around each page and has no address of its own. */
const FRAME = /(?:^|\/)src\/pages\/layout\.[jt]sx?$/;
export const frameOf = (root: string, { dir }: Part): string | undefined =>
  filesIn(join(root, dir, "src/pages"))
    .map(inRoot(root))
    .find((file) => FRAME.test(file));

export interface PageFile {
  path: string;
  file: string;
  /** The project it belongs to. Not there for a page without a frame, as of an add-on. */
  at?: string;
}

/** Sorts `/orders/new` before `/orders/:id`, so that the exact address is tried first. */
const fixedFirst = (one: { path: string }, other: { path: string }): number => {
  const [a, b] = [one, other].map(({ path }) => path.replaceAll(":", "\uffff"));
  return Number(a! > b!) - Number(a! < b!);
};

/** The address of each page: `src/pages/orders/[id].tsx` is `/orders/:id`, `src/pages/terms.md` is `/terms`. */
export const pagesOf = (
  root: string,
  { parts, addOns = [] }: Pick<Config, "addOns"> & { parts: readonly Part[] },
): PageFile[] =>
  [
    ...parts.flatMap(({ at, dir }) => {
      const pages = join(root, dir, "src/pages");
      return filesIn(pages, isPage)
        .map((file) => ({ file: inRoot(root)(file), path: pathOf(at, inRoot(pages)(file)), at }))
        .filter(({ file }) => !FRAME.test(file));
    }),
    // Last, so that a page of the project's own at this address comes first.
    { path: "/sign-in", file: "sawhorse/sign-in" },
    ...addOns.flatMap(({ pages = {}, framed }) =>
      Object.entries(pages).map(([path, file]) => ({ path, file, ...(framed && { at: "" }) })),
    ),
  ].toSorted(fixedFirst);

const pathOf = (at: string, file: string): string =>
  `${at}/${file.replace(isPage, "").replace(/\[(\w+)\]/g, ":$1")}`.replace(/\/index$/, "") || "/";

const isMade = (value: unknown): value is Action | Model =>
  typeof value === "object" && value !== null && "kind" in value && "name" in value;

export const thingOf = (
  made: Action | Model,
  where: Pick<Thing, "file" | "exported" | "inside">,
): Thing => ({ kind: made.kind, name: made.name, description: made.description, made, ...where });

/** Something that reads a folder while it runs, such as skills. `home` is the project the folder belongs to. */
export type WithFolder = { folder?: string; home?: string };
/** The folder of the project that a file belongs to: `../shop/`. */
export const dirOf = (file: string): string =>
  file.slice(0, file.lastIndexOf(`src/${IN_FOLDER.exec(file)?.[1]}/`));
/** The same in a built project, where nothing lies above. */
export const builtDirOf = (file: string): string => dirOf(file).replaceAll("..", "__up");

/** Everything the files export. Throws with the file and the reason when something isn't what its folder is for. `homeOf` gives the folder of a file's project on this disk. */
export function thingsIn(modules: Modules, homeOf = dirOf): Thing[] {
  const things: Thing[] = [];
  const all = Object.values(modules).flatMap((exports) => Object.values(exports).filter(isMade));
  const own = new Set(
    all.flatMap((one) => (one.kind === "model" ? Object.values((one as Model).tools) : [])),
  );
  for (const [file, exports] of Object.entries(modules)) {
    const kind = FOLDERS[IN_FOLDER.exec(file)?.[1] ?? ""] ?? "";
    const made = Object.entries(exports).filter((entry): entry is [string, Action | Model] =>
      isMade(entry[1]),
    );
    if (made.length === 0)
      throw new SawhorseError("not_configured", nothingIn(file, kind, exports));
    for (const [exported, one] of made) {
      // What a model can do by itself, handed on to pages and other programs.
      const handedOn = kind === "action" && own.has(one as Action);
      if (one.kind !== kind && !handedOn)
        throw new SawhorseError(
          "not_configured",
          `${file} brings the ${one.kind} "${one.name}". It belongs in src/${folderOf(one.kind)}.`,
        );
      things.push({ ...thingOf(one, { file, exported }), kind });
    }
  }
  return withoutDoubles(things).map((thing) => {
    if ((thing.made as WithFolder).folder) Object.assign(thing.made, { home: homeOf(thing.file) });
    return thing;
  });
}

const folderOf = (kind: string): string =>
  Object.entries(FOLDERS).find(([, one]) => one === kind)?.[0] ?? "a folder of its own";

function nothingIn(file: string, kind: string, exports: Record<string, unknown>): string {
  const [name] = Object.keys(exports);
  const has = name ? `exports ${name}, which is no ${kind}` : "exports nothing";
  return `${file} ${has}. Write: export const something = ${kind}({ name: "something", … }).`;
}

/** Adds the tools inside agents and models, and refuses two things of the same name. */
export function withoutDoubles(things: Thing[]): Thing[] {
  const known = new Map<string, Thing>();
  const all = things.flatMap((thing) => [
    thing,
    ...Object.entries((thing.made as Partial<Agent>).tools ?? {}).map(([exported, made]) =>
      thingOf(made, { file: thing.file, exported, inside: thing.kind }),
    ),
  ]);
  for (const thing of all) {
    const other = known.get(thing.name);
    if (other && other.made !== thing.made)
      throw new SawhorseError(
        "not_configured",
        `Two things are called "${thing.name}": ${other.file} and ${thing.file}. Rename one. A model brings list-, get-, create-, change- and remove- with its name: \`sawhorse docs models\` says how a page uses those.`,
      );
    // The file it was written in, not one that only uses it.
    if (!other || things.includes(thing)) known.set(thing.name, thing);
  }
  return [...known.values()];
}

/** What a page may know of a thing: its name and its fields, never its code. */
export interface Shown {
  kind: string;
  name: string;
  title: string;
  description?: string | undefined;
  /** Of a model, or of what an action takes. */
  fields?: readonly Field[];
  /** Of an agent. */
  suggestions?: readonly string[] | undefined;
  tools?: object;
}
export function shownOf({ kind, name, description, made }: Thing): Shown {
  const { suggestions, tools, inputSchema } = made as Partial<Agent & { suggestions: string[] }>;
  const { fields, title = wordsOf(name) } = made as Partial<Model>;
  return {
    kind,
    name,
    title,
    description,
    suggestions,
    ...(kind !== "agent" && { fields: fields ?? fieldsOf(inputSchema) }),
    ...(kind === "agent" && {
      tools: Object.fromEntries(
        Object.values(tools ?? {}).map((one) => {
          const { title: said = wordsOf(one.name) } = one as { title?: string };
          return [one.name, { title: said, fields: fieldsOf(one.inputSchema) }];
        }),
      ),
    }),
  };
}
