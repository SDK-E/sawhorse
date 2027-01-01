import { existsSync, readFileSync } from "node:fs";
import { run } from "./shell.ts";

interface MakerPackage {
  name: string;
  /** pnpm takes it out when it publishes. */
  packageManager?: string;
  homepage: string;
  author: { name: string; url: string };
  repository: { url: string };
  /** `npm`: whether strangers find the packages there. Until then they take them from the public copy. */
  maker: { publicPrefix: string; npm: boolean };
}

/** The folder Maker stands in, both in its repository and as an installed package. */
export const makerFolder = new URL("..", import.meta.url).pathname;

const own = JSON.parse(readFileSync(`${makerFolder}package.json`, "utf8")) as MakerPackage;
const scope = own.name.split("/")[0] as string;
const address = own.repository.url.replace(/^git\+|\.git$/g, "");
const framework = address.split("/").at(-1) as string;
/** What stands before the name of a part: "@home/" where the parts are made, "@owner/name-" in public. */
const prefix = own.name.slice(0, -"maker".length);

/**
 * Where the parts are made: the registry in the `.npmrc` of the repository Maker is started in, or its own. Only
 * those who land changes have one. In the public copy it is missing, and `check` does without.
 */
const settings = [".npmrc", `${makerFolder}.npmrc`].find((file) => existsSync(file));
const home =
  settings &&
  new RegExp(`^${scope}:registry=(\\S+)$`, "m").exec(readFileSync(settings, "utf8"))?.[1];
const registry = home ? new URL(home) : undefined;

export const hasHome = registry !== undefined;

/** Who makes it. Strangers may read this as the author of a package and as `madeBy` below, and nowhere else. */
export const { author } = own;

/** The framework's name and its public address. They stand in one place only: Maker's own package.json. */
export const identity = {
  scope,
  prefix,
  owner: registry?.pathname.split("/")[3] ?? scope.slice(1),
  host: registry?.origin ?? "",
  get packageManager() {
    return own.packageManager ?? `pnpm@${run(".", "pnpm", "--version").trim()}`;
  },
  public: address,
  /** "owner/name" of the public copy. */
  path: new URL(address).pathname.slice(1),
  /** Where strangers read how to use it. The packages lead there. */
  site: own.homepage,
  /** The one link to who makes it, as it stands in our pages. */
  madeBy: `[${author.name}](${author.url})`,
  framework,
  publicPrefix: own.maker.publicPrefix,
  npm: own.maker.npm,
};

export const registryUrl = registry?.href ?? "";

/** "core" for "@scope/core"; the package's name for "core". */
export const packageName = (part: string): string =>
  part === framework && prefix === identity.publicPrefix ? framework : `${prefix}${part}`;
export const partOf = (name: string): string =>
  name.startsWith(prefix) ? name.slice(prefix.length) : name;
export const isOurs = (name: string): boolean => name.startsWith(prefix);
