import { existsSync, realpathSync } from "node:fs";
import { join, relative } from "node:path";
import { SawhorseError } from "@sdk-e/sawhorse-core";
import { createServer, type ViteDevServer } from "vite";
import type { Config } from "./config.ts";
import {
  dirOf,
  filesOf,
  thingsIn,
  wordFilesOf,
  type Part,
  type Thing,
  type WordsFile,
} from "./find.ts";
import { CONFIG, readEnv, resolveConfig, type FullConfig } from "./project.ts";
import { viteConfig } from "./vite.ts";
import { loadWords, type WordsSource } from "./words.ts";

export interface Loaded {
  things: Thing[];
  config: FullConfig;
  /** What the project, and each one joined to it, wrote in its configuration. */
  configs: Config[];
}

/** The error to throw when a file imports a package that isn't installed. */
function missing({ message }: Error, root: string): SawhorseError | undefined {
  const [, name, by = ""] =
    /^Cannot find module '((?:@[^/']+\/)?[^./'][^/']*)[^']*' imported from '(.+)'/.exec(message) ??
    [];
  if (!name) return undefined;
  const words = `${name} is missing. ${relative(root, by)} uses it. Run: pnpm add ${name}`;
  return new SawhorseError("not_configured", words);
}

type Read = (file: string) => Promise<Record<string, unknown>>;
type Found = Part & { config: Config };

/** The project and all that are joined to it, however deep, each with its configuration. */
async function partsOf(
  root: string,
  read: Read,
  { at, dir }: Part,
  above = [""],
): Promise<Found[]> {
  const has = existsSync(join(root, dir, CONFIG));
  const config = (has ? (await read(dir + CONFIG))["default"] : {}) as Config;
  const found = [{ at, dir, config }];
  for (const [address, where] of Object.entries(config.projects ?? {})) {
    const place = join(root, dir, where.startsWith(".") ? "" : "node_modules", where);
    if (!existsSync(join(place, "src")))
      throw new SawhorseError("not_configured", `There is no project in ${where}, for ${address}.`);
    const inner = `${relative(root, realpathSync(place)).replaceAll("\\", "/")}/`;
    if (above.includes(inner))
      throw new SawhorseError("not_configured", `The project in ${where} stands in itself.`);
    found.push(...(await partsOf(root, read, { at: at + address, dir: inner }, [...above, inner])));
  }
  return found;
}

/** The project as it is on the disk, read through Vite so that a change is taken without a restart. */
export async function load(vite: ViteDevServer, root: string): Promise<Loaded> {
  readEnv(root);
  const read: Read = (file) =>
    vite.ssrLoadModule(join(root, file)).catch((error: Error) => {
      throw missing(error, root) ?? error;
    });
  const parts = await partsOf(root, read, { at: "", dir: "" });
  const modules: Record<string, Record<string, unknown>> = {};
  for (const file of parts.flatMap((part) => filesOf(root, part))) modules[file] = await read(file);
  const configs = parts.map(({ config }) => config);
  const words = wordFilesOf(root, parts, configs[0]!);
  const config = resolveConfig(root, configs, parts, words);
  const bring = ({ file, ...one }: WordsFile): WordsSource => ({
    ...one,
    load: async () => ({ default: {}, ...(await vite.ssrLoadModule(file)) }),
  });
  await loadWords(words.map(bring), config.languages);
  return { config, configs, things: thingsIn(modules, (file) => join(root, dirOf(file))) };
}

/** Tests and commands have their own cache, so they don't disturb that of a running `dev`. */
export const ownCache = (root: string) => ({ cacheDir: join(root, "node_modules/.vite-apart") });

/** A Vite that only reads the files of a project, for commands that end: it watches and serves nothing. */
export const viteForReading = (root: string): Promise<ViteDevServer> =>
  createServer({
    ...viteConfig({ root, dev: true, things: () => [] }),
    server: { middlewareMode: true, watch: null, ws: false },
    optimizeDeps: { noDiscovery: true },
    ...ownCache(root),
  });

/** Reads the project for a command that ends. */
export async function loadOnce(root: string): Promise<Loaded> {
  const vite = await viteForReading(root);
  try {
    return await load(vite, root);
  } finally {
    await vite.close();
  }
}
