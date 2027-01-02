import { hash } from "node:crypto";
import {
  cpSync,
  existsSync,
  globSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, join, relative } from "node:path";
import { parseEnv } from "node:util";
import { packagesOf } from "@sdk-e/sawhorse-agents";
import { SawhorseError } from "@sdk-e/sawhorse-core";
import { build as bundle, type Rolldown } from "vite";
import { builtDirOf, frameOf, isServerFile, pagesOf, type WithFolder } from "../find.ts";
import { loadOnce, type Loaded } from "../load.ts";
import { ownAgents, CONFIG, envFile, missingPackages, type FullConfig } from "../project.ts";
import type { Built } from "../run.ts";
import { CLIENT, PAGES, readJson, SERVER, viteConfig, wordsText } from "../vite.ts";

/** The files of PGlite, the PostgreSQL that runs inside the process. They can't be bundled. */
const PGLITE = [
  "package.json",
  "dist/**/*.js",
  "dist/pglite.wasm",
  "dist/pglite.data",
  "dist/initdb.wasm",
];

/** Makes `dist`: the server, the pages and a Dockerfile. It runs without `node_modules`. The server is in several pieces, each loaded when it is needed. */
export async function build(root: string): Promise<void> {
  const { things, config, configs } = await loadOnce(root);
  // Reading the project set it to development, and then React's development version would be bundled: larger, and each effect runs twice.
  process.env["NODE_ENV"] = "production";
  const [missing] = missingPackages(root, things, config);
  if (missing) throw new SawhorseError("not_configured", missing);
  const dist = join(root, "dist");
  rmSync(dist, { recursive: true, force: true });
  const files = await bundlePages(root, { things, config, configs }, dist);
  noSecretsIn(root, join(dist, "public"));
  const text = serverText(root, { things, config, configs }, files);
  const carried = carriedBy(config.parts.map(({ dir }) => join(root, dir)));
  const whole: Whole = new Map(
    carried.flatMap((one) => (one.whole ?? []).map((name) => [name, one.asked])),
  );
  if (config.files)
    whole.set(
      "sharp",
      createRequire(createRequire(import.meta.url).resolve("@sdk-e/sawhorse-files")),
    );
  const whose = { root, dev: false, things: () => things, server: () => text };
  await bundleServer(whose, { dist, whole, hasFiles: Boolean(config.files) });
  addPglite(dist);
  addWhole(dist, whole);
  for (const { beside = [], folder } of carried)
    for (const file of beside) cpSync(join(folder, file), join(dist, basename(file)));
  for (const { made, file } of things) {
    const { folder, home = "" } = made as WithFolder;
    if (folder)
      cpSync(join(home, folder), join(dist, builtDirOf(file), folder), { recursive: true });
  }
  writeFileSync(join(dist, "package.json"), '{ "type": "module" }\n');
  const needs = carried.flatMap(({ system = [] }) => system);
  writeFileSync(join(dist, "Dockerfile"), dockerfile(needs));
}

/** Bundles the pages twice: for browsers, and for the server that draws them first. */
async function bundlePages(root: string, { things, config }: Loaded, dist: string): Promise<Files> {
  const pages = viteConfig({ root, dev: false, things: () => things, config: () => config });
  const forBrowsers = async (rolldownOptions: Rolldown.RolldownOptions, write = true) => {
    const outDir = join(dist, "public");
    const sourcemap = write && ("hidden" as const);
    const how = { outDir, write, sourcemap, chunkSizeWarningLimit: 1000, rolldownOptions };
    return ((await bundle({ ...pages, build: how })) as Rolldown.RolldownOutput).output;
  };
  // First only to see what each page loads, then with that in few files.
  const groups = [together(await forBrowsers({ input: CLIENT }, false), root, config)];
  const output = { codeSplitting: { groups } };
  const made = await forBrowsers({ input: CLIENT, preserveEntrySignatures: false, output });
  sayWhatBringsTheServer(root, made, config);
  // What each place in the scripts was before they were made. It stands beside the program, and nobody can fetch it.
  mkdirSync(join(dist, "maps"));
  for (const { fileName } of made.filter((one) => one.fileName.endsWith(".map")))
    renameSync(join(dist, "public", fileName), join(dist, "maps", basename(fileName)));
  for (const { at, dir } of config.parts) {
    const files = join(root, dir, "public");
    if (at && existsSync(files))
      cpSync(files, join(dist, "public"), { recursive: true, force: false });
  }
  await bundle({
    ...pages,
    ssr: { noExternal: true },
    publicDir: false,
    build: {
      ssr: true,
      outDir: join(dist, "pages"),
      target: "node26",
      minify: true,
      rolldownOptions: { input: PAGES, output: { entryFileNames: "pages.js" } },
    },
  });
  return filesIn(made, root, config);
}

const TAKES_THE_SERVER = /^import\s+(?!type\b)[^;]*?from\s*["']sawhorse["']/m;
/** A plain file that takes something from "sawhorse" brings all of its server into every page that uses it. Nothing breaks, so it is said. */
function sayWhatBringsTheServer(root: string, made: Output, { parts }: FullConfig): void {
  const inside = made.flatMap((one) => (one.type === "chunk" ? Object.entries(one.modules) : []));
  const isThere = ([id, { renderedLength }]: (typeof inside)[number]) =>
    /@?sawhorse[+/]core.*\/(machine|context|save)\.js$/.test(id) && renderedLength > 0;
  if (!inside.some(isThere)) return;
  // Of models and actions a page only gets their names and fields, whatever they take.
  const files = inside
    .map(([id]) => relative(root, id.split("?")[0]!))
    .filter((file) => !/^\0|node_modules/.test(file) && existsSync(join(root, file)))
    .filter((file) => !isServerFile(file, parts))
    .filter((file) => TAKES_THE_SERVER.test(readFileSync(join(root, file), "utf8")));
  for (const file of new Set(files))
    console.warn(
      `  ${file} is used by a page and takes something from "sawhorse", so the whole server part goes to every browser. Take z from "zod", or put what the page needs into a file of its own. Types may stay.`,
    );
}

/** Escapes every letter outside of ASCII. With a single one, Node keeps the whole program at two bytes a letter: 3 MB more memory. */
const onlyAscii = (text: string): string =>
  text.replace(/[^\0-\x7f]/g, (one) => `\\u${one.charCodeAt(0).toString(16).padStart(4, "0")}`);

/** `system`: packages of Debian that an add-on can't do without. */
const dockerfile = (system: string[]): string => `FROM node:26-slim
WORKDIR /app
${system.length ? `RUN apt-get update && apt-get install -y --no-install-recommends ${[...new Set(system)].join(" ")} && rm -rf /var/lib/apt/lists/*\n` : ""}RUN chown node:node /app
COPY --chown=node:node . .
ENV NODE_ENV=production
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --start-interval=1s CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/healthz').then((it) => process.exit(it.ok ? 0 : 1))"
CMD ["node", "server.js"]
`;

type Files = Required<Built["files"]>;
type Output = Rolldown.RolldownOutput["output"];
/** Puts what the same pages load into one file. Whatever several projects share goes by project, or a page would still ask for a hundred. */
function together(output: Output, root: string, config: FullConfig) {
  const { more } = filesIn(output, root, config);
  const within = config.parts.map(({ at }) => at).toSorted();
  const projectOf = (path: string) => within.findLast((at) => `${path}/`.startsWith(`${at}/`));
  const names = new Map<string, string>();
  for (const one of output) {
    const pages = Object.keys(more).filter((path) => more[path]!.includes(`/${one.fileName}`));
    const projects = new Set(pages.map(projectOf));
    const name = hash("sha256", [...(projects.size > 1 ? projects : pages)].join()).slice(0, 8);
    if (one.type === "chunk" && pages[0]) for (const id of one.moduleIds) names.set(id, name);
  }
  const name = (id: string) => names.get(id);
  return { debugName: "pages", name, includeDependenciesRecursively: false };
}

/** The one script, by the name the bundler gave it, and the scripts and styles each page loads beside it. */
function filesIn(output: Output, root: string, config: FullConfig): Files {
  const chunks = output.filter((one) => one.type === "chunk");
  const named = new Map(chunks.map((one) => [one.fileName, one]));
  const entry = chunks.find(({ isEntry }) => isEntry)!;
  const holding = (file = "") => chunks.find((one) => one.moduleIds.includes(join(root, file)));
  // What others build on stands first, so that the styles of a single page win.
  const withAll = (chunk = entry, all = new Set<string>()): Set<string> => {
    if (all.has(`/${chunk.fileName}`)) return all;
    all.add(`/${chunk.fileName}`);
    for (const one of chunk.imports) withAll(named.get(one), all);
    const isOwn = (css: string) => Number(css.includes(`/${chunk.name}-`));
    const styles = [...chunk.viteMetadata!.importedCss].toSorted((a, b) => isOwn(a) - isOwn(b));
    for (const one of styles) all.add(`/${one}`);
    return all;
  };
  const frames = new Map(config.parts.map((part) => [part.at, frameOf(root, part)]));
  const pages = [{ path: "/not-found", file: "", at: "" }, ...pagesOf(root, config)];
  const more = pages.map(({ path, file, at = "" }) => {
    const own = [frames.get(""), frames.get(at), file].map((one) => withAll(holding(one)));
    return [path, [...new Set([withAll(), ...own].flatMap((one) => [...one]))]];
  });
  // Of two pages at one address the first is shown.
  return { script: `/${entry.fileName}`, more: Object.fromEntries(more.toReversed()) };
}

const list = (keys: Iterable<string>, letter: string): string =>
  [...keys].map((key, i) => `${JSON.stringify(key)}: ${letter}${i}`).join(", ");

/** Packages that are only loaded when somebody needs them. */
const later = (packages: Iterable<readonly [string, string]>): string =>
  [...packages]
    .map(([key, name]) => `${JSON.stringify(key)}: () => import(${JSON.stringify(name)})`)
    .join(", ");

/** The code of `server.js`. It names everything that was found, so a live project searches for nothing. */
function serverText(root: string, { things, config }: Loaded, its: Files): string {
  const files = [...new Set(things.map(({ file }) => file))];
  const makers = new Map(
    ownAgents(things).flatMap(({ model }) => Object.entries(packagesOf(model))),
  );
  const all = config.parts.map(({ dir }) => join(root, dir, CONFIG));
  const has = all.filter((file) => existsSync(file));
  // The project comes first, also when it has no configuration.
  const [own, ...others] = [...(has[0] === all[0] ? [] : ["{}"]), ...has.map((_, i) => `c${i}`)];
  return [
    'import { serve } from "sawhorse/run";',
    ...files.map((file, i) => `import * as m${i} from ${JSON.stringify(join(root, file))};`),
    ...has.map((file, i) => `import c${i} from ${JSON.stringify(file)};`),
    `await serve({ folder: import.meta.dirname, built: "${new Date().toISOString()}", files: ${JSON.stringify(its)},`,
    `  configs: [{ name: ${JSON.stringify(config.name)}, ...${own} }, ${others.join(", ")}],`,
    `  modules: { ${list(files, "m")} }, makers: { ${later(makers)} },`,
    `  pages: ${JSON.stringify(pagesOf(root, config).map(({ path }) => path))},`,
    `  words: [${wordsText(config.words)}],`,
    `  within: ${JSON.stringify(config.parts.map(({ at }) => at))} });`,
  ].join("\n");
}

/** The server, in several files that lie beside each other. */
async function bundleServer(
  whose: Parameters<typeof viteConfig>[0],
  { dist, whole, hasFiles }: { dist: string; whole: Whole; hasFiles: boolean },
): Promise<void> {
  await bundle({
    ...viteConfig(whose),
    ssr: { noExternal: true, external: ["@electric-sql/pglite", "sharp", ...whole.keys()] },
    publicDir: false,
    build: {
      ssr: true,
      outDir: dist,
      emptyOutDir: false,
      target: "node26",
      rolldownOptions: {
        input: SERVER,
        // The S3 library is a fifth of a server, and only a project with `files` can use it.
        external: hasFiles ? [] : ["@tus/s3-store"],
        output: {
          entryFileNames: "server.js",
          chunkFileNames: "server-[name].js",
          minify: { compress: true, mangle: false },
        },
      },
    },
  });
  for (const file of globSync(join(dist, "server*.js")))
    writeFileSync(file, onlyAscii(readFileSync(file, "utf8")));
}

/** PGlite stays a package of its own, because it reads files that lie beside it. */
function addPglite(dist: string): void {
  const core = createRequire(createRequire(import.meta.url).resolve("@sdk-e/sawhorse-core"));
  const from = join(dirname(core.resolve("@electric-sql/pglite")), "..");
  for (const file of PGLITE.flatMap((one) => globSync(one, { cwd: from })))
    cpSync(join(from, file), join(dist, "node_modules/@electric-sql/pglite", file));
}

/** Packages that can't become a part of one file, each with who asks for it. */
type Whole = Map<string, NodeJS.Require>;

interface Carried {
  whole?: string[];
  beside?: string[];
  system?: string[];
  /** Where the package lies that says so, and who asks in its name. */
  folder: string;
  asked: NodeJS.Require;
}
/**
 * What a project or one of its add-ons names in its package.json, because it can't become a part of the server: whole packages,
 * programs of its own that stand beside the server, and packages of the system it runs on:
 * `"sawhorse": { "whole": ["canvas"], "beside": ["dist/map-worker.js"], "system": ["chromium"] }`.
 */
function carriedBy(projects: string[]): Carried[] {
  const files = projects.flatMap((project) => {
    const own = join(project, "package.json");
    if (!existsSync(own)) return [];
    const packages = Object.keys(readJson(own).dependencies ?? {});
    return [own, ...packages.map((one) => join(project, "node_modules", one, "package.json"))];
  });
  return [...new Set(files.filter((one) => existsSync(one)).map((one) => realpathSync(one)))].map(
    (file) => ({ ...readJson(file).sawhorse, folder: dirname(file), asked: createRequire(file) }),
  );
}

/** Copies them with all they depend on: a package that is partly a native program, such as sharp, or that reads files of its own. */
function addWhole(dist: string, whole: Whole): void {
  const add = (name: string, asked: NodeJS.Require): void => {
    // With a file behind it, or a package called `buffer` would be taken for the part of Node with this name.
    const from = asked.resolve
      .paths(`${name}/package.json`)!
      .find((path) => existsSync(join(path, name)));
    const to = join(dist, "node_modules", name);
    if (!from || existsSync(to)) return;
    cpSync(join(from, name), to, { recursive: true, dereference: true });
    const file = join(realpathSync(join(from, name)), "package.json");
    const { dependencies, optionalDependencies } = readJson(file);
    const next = createRequire(file);
    for (const one of Object.keys({ ...dependencies, ...optionalDependencies })) add(one, next);
  };
  for (const [name, asked] of whole) {
    add(name, asked);
    if (!existsSync(join(dist, "node_modules", name)))
      throw new SawhorseError("not_configured", `${name} stands in "whole" and isn't installed.`);
  }
}

/** Throws when the value of a secret from `.env` is in a script that browsers get. */
function noSecretsIn(root: string, folder: string): void {
  const file = join(root, envFile.name);
  if (!existsSync(file)) return;
  const secrets = Object.entries(parseEnv(readFileSync(file, "utf8"))).filter(
    ([key, value]) => !key.startsWith("PUBLIC_") && value!.length > 7,
  );
  for (const page of globSync("**/*.js", { cwd: folder })) {
    const text = readFileSync(join(folder, page), "utf8");
    const found = secrets.find(([, value]) => text.includes(value!));
    if (found)
      throw new SawhorseError("not_configured", `A page gives the value of ${found[0]} away.`);
  }
}
