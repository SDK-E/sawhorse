import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import react from "@vitejs/plugin-react";
import { createLogger, type InlineConfig, type Plugin } from "vite";
import {
  ALONE,
  frameOf,
  isServerFile,
  pagesOf,
  partOf,
  shownOf,
  type Thing,
  type WordsFile,
} from "./find.ts";
import type { Model } from "@sdk-e/sawhorse-core";
import type { FullConfig } from "./project.ts";
import { markdownModule } from "./markdown.ts";

// Files that only exist while Vite runs. `project` below writes them.
/** The one script of all pages. */
export const CLIENT = "virtual:sawhorse/client";
/** The same pages, for the server to draw. */
export const PAGES = "virtual:sawhorse/pages";
/** The one file of a built server. */
export const SERVER = "virtual:sawhorse/server";

/** Parts of libraries that we never call, each with what stands in its place. They would be 15% of a built server. */
const UNUSED: Readonly<Record<string, string>> = {
  "@ai-sdk/gateway": `export class GatewayError extends Error { static isInstance() { return false; } constructor() { super("The AI Gateway is not in a built project."); } }
export const gateway = () => { throw new GatewayError(); };
export { gateway as createGateway, gateway as verifyGatewayWebhook, GatewayError as GatewayAuthenticationError, GatewayError as GatewayWebhookVerificationError };`,
  "@modelcontextprotocol/server/_shims": `export { default as process } from "node:process";
export class DefaultJsonSchemaValidator { getValidator() { throw new Error("This is not in a built project."); } }`,
};

/** Better Auth brings code for every kind of database. We only use PostgreSQL. */
const OTHER_DATABASE =
  /\/((?:mssql|mysql|sqlite|(?:bun|node|d1)-sqlite)-[a-z-]+[a-z])(?:-\w{8})?\.m?js$/;
function unusedText(id: string): string | undefined {
  const other = OTHER_DATABASE.exec(id)?.[1]?.replace(/(?:^|-)(\w)/g, (_, letter: string) =>
    letter.toUpperCase(),
  );
  return other ? `export class ${other} {}` : UNUSED[id];
}

export interface ViteOptions {
  root: string;
  dev: boolean;
  things: () => Thing[];
  /** Not known yet while the project is read for the first time. */
  config?: () => FullConfig;
  /** The text of the server's file, for a build. */
  server?: () => string;
}

export const readJson = (file: string) => JSON.parse(readFileSync(file, "utf8"));
const logger = createLogger("warn");
const { error, warn } = logger;
/** We print the mistakes in a project's files ourselves, so Vite doesn't print them a second time. */
logger.error = (words, how) => /^\S*Error when evaluating SSR/.test(words) || error(words, how);
/** What an add-on brings to pages may be something else than fields. */
logger.warn = (words, how) => /Import `fields` .*undefined/.test(words) || warn(words, how);

/** How Vite is set up for a project: its pages, and nothing of its server in a page. */
export const viteConfig = (options: ViteOptions): InlineConfig => ({
  root: options.root,
  configFile: false,
  appType: "custom",
  customLogger: logger,
  envPrefix: "PUBLIC_",
  plugins: [react({ jsxImportSource: "sawhorse" }), project(options), filesInside],
  resolve: { dedupe: ["react", "react-dom", "sawhorse", ...addOnPackages(options.root)] },
  ssr: { external: ["sawhorse"] },
  environments: { pages: {} },
  // React itself is brought by its plugin.
  optimizeDeps: {
    include: [
      ...["client", "react", "helpers", "sign-in", "window"].map((door) => `sawhorse/${door}`),
      ...addOnPackages(options.root).flatMap((id) => pageDoors(options.root, id)),
    ],
  },
});

/** An installed package that is an add-on: it has `sawhorse` under peerDependencies. */
function addOnPackage(root: string, id: string) {
  const at = join(root, "node_modules", id, "package.json");
  const said = existsSync(at) && readJson(at);
  return said?.peerDependencies?.sawhorse && { door: said.exports?.["."]?.browser };
}
/** What pages take from an add-on. Found only when somebody opens one, it would load that first visit a second time. */
const pageDoors = (root: string, id: string): string[] =>
  Object.keys(readJson(join(root, "node_modules", id, "package.json")).exports ?? {})
    .filter((door) => /^\.\/(react|pages?)(\/|$)/.test(door))
    .map((door) => id + door.slice(1));
/** The names of all add-ons. A joined project may have its own copy of one, and two copies don't know each other. */
export const addOnPackages = (root: string): string[] =>
  Object.keys(readJson(join(root, "package.json")).dependencies ?? {}).filter((id) =>
    addOnPackage(root, id),
  );

/** The file an add-on has for browsers. The server also takes it to draw a page, because the usual one holds the server's code. */
function browserEntry(root: string, id: string): string | undefined {
  const { door } = addOnPackage(root, id) ?? {};
  return door && join(root, "node_modules", id, door);
}

/** A library may read a file that lies beside it, such as a table or a font. In a built server that file is written into the code. */
const READ_BESIDE =
  /readFileSync\(\s*new URL\(\s*(["'])(\.[^"']+)\1\s*,\s*import\.meta\.url\s*\)\s*(?:,\s*["'](utf-?8)["']\s*)?\)/g;
export const inlineFiles = (text: string, id: string): string =>
  text.replace(READ_BESIDE, (all, _, name: string, asText?: string) => {
    const file = join(dirname(id.split("?")[0]!), name);
    if (!existsSync(file)) return all;
    const bytes = `Buffer.from("${readFileSync(file, "base64")}", "base64")`;
    return asText ? `${bytes}.toString()` : bytes;
  });

const filesInside: Plugin = {
  name: "sawhorse-files",
  apply: "build",
  applyToEnvironment: ({ name }) => name === "ssr",
  transform: {
    filter: { id: /node_modules/, code: /readFileSync\(\s*new URL/ },
    handler: inlineFiles,
  },
};

/** In development, an address without a page opens the window. A built project has nothing of it. */
const OPEN_WINDOW = '.then(async (found) => found || (await import("sawhorse/window")).open())';

function project({ root, dev, things, config, server }: ViteOptions): Plugin {
  const fileOf = (id = "") => relative(root, id.split("?")[0]!).replaceAll("\\", "/");
  const inPage = (environment: string) => environment !== "ssr" || !(dev || server);
  return {
    name: "sawhorse",
    enforce: "pre",
    resolveId(id, from) {
      const isUnused = server && from?.includes("node_modules") && unusedText(id);
      if (isUnused || [CLIENT, PAGES, SERVER].includes(id)) return `\0${id}`;
      if (!config || !inPage(this.environment.name)) return undefined;
      const part = partOf(fileOf(from), config().parts) ?? ALONE[0]!;
      return browserEntry(root, id) ?? browserEntry(join(root, part.dir), id);
    },
    load(id) {
      if (id === `\0${CLIENT}`)
        return `import { mount } from "sawhorse/client";\n${pagesText(root, config!())}\n// A page's script may be gone, as this one may: \`RELOAD\` in html.ts.\nmount(all, ${dev})${dev ? OPEN_WINDOW : ""}.catch((error) => { document.querySelector("script[onerror]")?.dispatchEvent(new Event("error")); throw error; });`;
      if (id === `\0${PAGES}`)
        return `import { createDraw } from "sawhorse/draw";\n${pagesText(root, config!())}\nexport const draw = createDraw(all);`;
      if (id === `\0${SERVER}`) return server?.();
      const unused = id.startsWith("\0") && unusedText(id.slice(1));
      if (unused) return unused;
      const file = fileOf(id);
      if (inPage(this.environment.name) && isServerFile(file, config?.().parts))
        return browserStubFor(file, things());
      return undefined;
    },
    transform: {
      filter: { id: /\/src\/.*\.md$/ },
      // No map: a place in the code says nothing about a line of the text.
      handler: (text, id) => ({
        code: markdownModule(text, fileOf(id).includes("src/pages/")),
        map: { mappings: "" },
      }),
    },
  };
}

const load = (file: string): string => `() => import(${JSON.stringify(file)})`;

/** The code that lists the files of words. Each is loaded when somebody needs its language. */
export const wordsText = (words: readonly WordsFile[]): string =>
  words.map(({ file, ...one }) => `{ ...${JSON.stringify(one)}, load: ${load(file)} }`).join(", ");

const pagesText = (root: string, settled: FullConfig): string => {
  const { parts: projects, addOns, languages, words } = settled;
  const pages = pagesOf(root, settled).map(({ path, file, at }) => {
    const from = at === undefined || !file.includes("src/pages/") ? file : join(root, file);
    return `{ path: ${JSON.stringify(path)}, load: ${load(from)}, at: ${JSON.stringify(at)} }`;
  });
  const frames = projects.map((part) => {
    const file = frameOf(root, part);
    return `${JSON.stringify(part.at)}: ${file && load(join(root, file))}`;
  });
  const parts = addOns.flatMap(({ react: module }) => module ?? []);
  return [
    ...parts.map((module, i) => `import * as p${i} from ${JSON.stringify(module)};`),
    `const all = { pages: [${pages.join(", ")}], frames: { ${frames.join(", ")} },`,
    `  languages: ${JSON.stringify(languages)}, words: [${wordsText(words)}],`,
    `  kinds: { ${parts.map((_, i) => `...p${i}.fields`).join(", ")} } };`,
  ].join("\n");
};

/** What goes when `remove` of a model is pressed: all that can't be without its record. */
function alongWith({ made }: Thing, things: Thing[]): string[] | undefined {
  const models = things.filter(({ kind }) => kind === "model").map((one) => one.made as Model);
  const of = models.find(({ tools }) => tools.remove === made);
  const leads = ({ link, optional }: Model["fields"][number]) => link === of?.name && !optional;
  return of && models.filter(({ fields }) => fields.some(leads)).map(({ title }) => title);
}

/** The code a page gets when it imports a file of the server: names and fields, never the code. */
const browserStubFor = (file: string, things: Thing[]): string =>
  things
    .filter((thing) => thing.file === file && !thing.inside)
    .map((one) => {
      const shown = { ...shownOf(one), along: alongWith(one, things) };
      return `export const ${one.exported} = ${JSON.stringify(shown)};`;
    })
    .join("\n");
