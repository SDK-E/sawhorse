import {
  cpSync,
  existsSync,
  globSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { parseEnv } from "node:util";
import { packagesOf, type Agent } from "@sdk-e/sawhorse-agents";
import { SawhorseError } from "@sdk-e/sawhorse-core";
import { build as bundle, type ManifestChunk } from "vite";
import { builtDirOf, frameOf, pagesOf, type WithFolder } from "../find.ts";
import { loadOnce, type Loaded } from "../load.ts";
import { CONFIG, envFile, missingPackages, type FullConfig } from "../project.ts";
import type { Built } from "../run.ts";
import { CLIENT, PAGES, SERVER, viteConfig, wordsText } from "../vite.ts";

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
  await bundlePages(root, { things, config, configs }, dist);
  const files = filesIn(dist, root, config);
  noSecretsIn(root, join(dist, "public"));
  const text = serverText(root, { things, config, configs }, files);
  await bundle({
    ...viteConfig({ root, dev: false, things: () => things, server: () => text }),
    ssr: { noExternal: true, external: ["@electric-sql/pglite", "sharp"] },
    publicDir: false,
    build: {
      ssr: true,
      outDir: dist,
      emptyOutDir: false,
      target: "node26",
      rolldownOptions: {
        input: SERVER,
        // The S3 library is a fifth of a server, and only a project with `files` can use it.
        external: config.files ? [] : ["@tus/s3-store"],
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
  addPglite(dist);
  if (config.files) addSharp(dist);
  for (const { made, file } of things) {
    const { folder, home = "" } = made as WithFolder;
    if (folder)
      cpSync(join(home, folder), join(dist, builtDirOf(file), folder), { recursive: true });
  }
  writeFileSync(join(dist, "package.json"), '{ "type": "module" }\n');
  writeFileSync(join(dist, "Dockerfile"), DOCKERFILE);
}

/** Bundles the pages twice: for browsers, and for the server that draws them first. */
async function bundlePages(root: string, { things, config }: Loaded, dist: string): Promise<void> {
  const pages = viteConfig({ root, dev: false, things: () => things, config: () => config });
  await bundle({
    ...pages,
    build: {
      outDir: join(dist, "public"),
      chunkSizeWarningLimit: 1000,
      manifest: true,
      rolldownOptions: { input: CLIENT },
    },
  });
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
}

/** Escapes every letter outside of ASCII. With a single one, Node keeps the whole program at two bytes a letter: 3 MB more memory. */
const onlyAscii = (text: string): string =>
  text.replace(/[^\0-\x7f]/g, (one) => `\\u${one.charCodeAt(0).toString(16).padStart(4, "0")}`);

const DOCKERFILE = `FROM node:26-slim
WORKDIR /app
RUN chown node:node /app
COPY --chown=node:node . .
ENV NODE_ENV=production
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --start-interval=1s CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/healthz').then((it) => process.exit(it.ok ? 0 : 1))"
CMD ["node", "server.js"]
`;

type Files = Built["files"];
/** The one script, by the name the bundler gave it, and the scripts and styles each page loads beside it. */
function filesIn(dist: string, root: string, config: FullConfig): Files {
  const folder = join(dist, "public/.vite");
  const manifest: Record<string, ManifestChunk> = JSON.parse(
    readFileSync(join(folder, "manifest.json"), "utf8"),
  );
  rmSync(folder, { recursive: true });
  const [entry] = Object.entries(manifest).find(([, { isEntry }]) => isEntry)!;
  const withAll = (key = "", all = new Set<string>()): Set<string> => {
    const { file, imports = [], css = [] } = manifest[key] ?? {};
    if (!file || all.has(`/${file}`)) return all;
    for (const one of [file, ...css]) all.add(`/${one}`);
    for (const one of imports) withAll(one, all);
    return all;
  };
  const frames = new Map(config.parts.map((part) => [part.at, frameOf(root, part)]));
  const styles = Object.values(manifest).flatMap(({ css = [] }) => css);
  // What more parts import stands first, so that the styles of a single part win.
  const users = (file: string) => styles.filter((one) => `/${one}` === file).length;
  const pages = [{ path: "/not-found", file: "", at: "" }, ...pagesOf(root, config)];
  const more = pages.map(({ path, file, at = "" }) => {
    const all = [entry, frames.get(""), frames.get(at), file].flatMap((one) => [...withAll(one)]);
    return [path, [...new Set(all)].slice(1).toSorted((a, b) => users(b) - users(a))];
  });
  return {
    script: `/${manifest[entry]!.file}`,
    more: Object.fromEntries(more),
  };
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
    things
      .filter(({ kind }) => kind === "agent")
      .flatMap(({ made }) => Object.entries(packagesOf((made as Agent).model))),
  );
  const has = config.parts
    .map(({ dir }) => join(root, dir, CONFIG))
    .filter((file) => existsSync(file));
  const own = has[0] === join(root, CONFIG);
  return [
    'import { serve } from "sawhorse/run";',
    ...files.map((file, i) => `import * as m${i} from ${JSON.stringify(join(root, file))};`),
    ...has.map((file, i) => `import c${i} from ${JSON.stringify(file)};`),
    `await serve({ folder: import.meta.dirname, built: "${new Date().toISOString()}", files: ${JSON.stringify(its)},`,
    `  configs: [{ name: ${JSON.stringify(config.name)}, ...${own ? "c0" : "{}"} }, ${has
      .map((_, i) => `c${i}`)
      .slice(own ? 1 : 0)
      .join(", ")}],`,
    `  modules: { ${list(files, "m")} }, makers: { ${later(makers)} },`,
    `  pages: ${JSON.stringify(pagesOf(root, config).map(({ path }) => path))},`,
    `  words: [${wordsText(config.words)}],`,
    `  within: ${JSON.stringify(config.parts.map(({ at }) => at))} });`,
  ].join("\n");
}

/** PGlite stays a package of its own, because it reads files that lie beside it. */
function addPglite(dist: string): void {
  const core = createRequire(createRequire(import.meta.url).resolve("@sdk-e/sawhorse-core"));
  const from = join(dirname(core.resolve("@electric-sql/pglite")), "..");
  for (const file of PGLITE.flatMap((one) => globSync(one, { cwd: from })))
    cpSync(join(from, file), join(dist, "node_modules/@electric-sql/pglite", file));
}

/** sharp, which resizes pictures, is partly a native program, so it is copied with all it depends on. */
function addSharp(dist: string): void {
  const add = (name: string, asked: NodeJS.Require): void => {
    const from = asked.resolve.paths(name)!.find((path) => existsSync(join(path, name)));
    const to = join(dist, "node_modules", name);
    if (!from || existsSync(to)) return;
    cpSync(join(from, name), to, { recursive: true, dereference: true });
    const file = join(realpathSync(join(from, name)), "package.json");
    const { dependencies, optionalDependencies } = JSON.parse(readFileSync(file, "utf8"));
    const next = createRequire(file);
    for (const one of Object.keys({ ...dependencies, ...optionalDependencies })) add(one, next);
  };
  add("sharp", createRequire(createRequire(import.meta.url).resolve("@sdk-e/sawhorse-files")));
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
      throw new SawhorseError(
        "not_configured",
        `The value of ${found[0]} would go to every browser. A page uses it.`,
      );
  }
}
