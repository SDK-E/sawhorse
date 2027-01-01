import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { packageOf, publishedVersions } from "../dock.ts";
import { identity } from "../identity.ts";
import { program } from "../program.ts";
import {
  aroundAll,
  filesIn,
  LOCKFILE,
  NOT_TEXT,
  privateFiles,
  publicFiles,
  publicForm,
} from "../public.ts";
import { type Manifest, Repository } from "../repository.ts";
import { attempt, Problem, run } from "../shell.ts";
import { writeFiles } from "../skeleton.ts";
import { until } from "../until.ts";

/** How often it begins again when another part was put there in the same moment. */
const TRIES = 6;

/** Set where the machine runs: a key that may push to the public copy, and whose name its commits bear. */
const key = process.env["PUBLIC_KEY"];
const author = process.env["PUBLIC_AUTHOR"];

/** The code host as git reaches it: port 443, which no firewall closes, and the key it shows, from its own page on that. */
const HOST = "ssh.github.com:443";
const HOST_KEY = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOMqqnkVzrm0SdG6UOoqKLsabgH5C9okWi0dh2l9GKJl";

/**
 * Gives a published version to everybody: its files in one commit of the public copy, which holds all
 * parts and none of our history, and its packages beside them. An action there makes a release of
 * them, and takes them to npm once we are there. `tries` does all of it but the last step, so nothing gets out.
 */
export async function mirror(repository: Repository, { tries = false } = {}): Promise<void> {
  if (!key || !author) return console.log("No public copy is set up here.");
  const { part, manifest } = repository;
  const tag = `${part}@${manifest.version}`;
  const packages = await packagesOf(repository);
  const found = [
    ...privateFiles(publicFiles(repository)),
    ...packages.flatMap(({ found: it }) => it),
  ];
  if (found.length > 0) throw new Problem(["Not made public.", ...found].join("\n"));
  if (!put(repository, tag, packages, tries)) return console.log(`${tag} is public already.`);
  console.log(tries ? `${tag} could go.` : `Public: ${identity.public}/tree/${tag}`);
}

interface Package {
  /** The name of its file, `core-1.2.3.tgz` with its public name before the version. */
  file: string;
  content: Buffer;
  /** What strangers may not read, and stands in it. */
  found: string[];
}

/** What came out of the registry at home, tested there, with the public names in it. */
async function packagesOf(repository: Repository): Promise<Package[]> {
  const { part, manifest } = repository;
  // What `pnpm create` starts asks npm for the newest version, so it waits until we are there.
  const parts = identity.npm && repository.has("create/package.json") ? [part, "create"] : [part];
  // The job before this one is the one that publishes. When it was only docs, this version is there long since.
  await until(`${part} ${manifest.version} to be published`, async () =>
    (await publishedVersions(part)).includes(manifest.version),
  );
  return Promise.all(
    parts.map(async (one) => {
      const content = await packageOf(one, manifest.version);
      return inScratch((folder) => renamed(content, folder));
    }),
  );
}

/** The same package under its public name. The same content gives the same fingerprint, whenever it is made. */
function renamed(content: Uint8Array, folder: string): Package {
  writeFileSync(join(folder, "home.tgz"), content);
  run(folder, "tar", "-xzf", "home.tgz");
  const files = filesIn(join(folder, "package"));
  for (const [file, text] of files)
    if (!NOT_TEXT.test(file)) {
      files.set(file, Buffer.from(publicForm(file)(text.toString())));
      writeFileSync(join(folder, "package", file), files.get(file) as Buffer);
    }
  const { name, version } = JSON.parse(String(files.get("package.json"))) as Manifest;
  const file = `${basename(name)}-${version}.tgz`;
  const alike = ["--sort=name", "--mtime=@499162500", "--owner=0", "--group=0", "--numeric-owner"];
  run(folder, "tar", ...alike, "--mode=u=rwX,go=rX", "-I", "gzip -n", "-cf", file, "package");
  return { file, content: readFileSync(join(folder, file)), found: privateFiles(files) };
}

const fingerprint = (content: Buffer): string =>
  `sha512-${createHash("sha512").update(content).digest("base64")}`;

function inScratch<T>(work: (folder: string) => T): T {
  const folder = mkdtempSync(join(tmpdir(), "maker-public-"));
  try {
    return work(folder);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

/** One commit on the newest public main. Nothing when this version is there. */
function put(repository: Repository, tag: string, packages: Package[], tries: boolean): boolean {
  for (let tried = 0; tried < TRIES; tried++) {
    const done = inScratch((folder) => attemptPut(repository, tag, { packages, tries, folder }));
    if (done !== undefined) return done;
  }
  throw new Problem(`Others were faster ${TRIES} times. Run it again.`);
}

interface Load {
  packages: Package[];
  tries: boolean;
  folder: string;
}

function attemptPut(
  repository: Repository,
  tag: string,
  { packages, tries, folder }: Load,
): boolean | undefined {
  const { copy, git, must } = gitWithKey(folder);
  must("clone", "--quiet", "--depth", "1", `ssh://git@${HOST}${pathOf(identity.public)}.git`, ".");
  const isThere = (one: string) => must("ls-remote", "--tags", "origin", `refs/tags/${one}`) !== "";
  if (isThere(tag)) return false;
  /** The fingerprint of a neighbour, from the tag it went out with. */
  const printOf = (part: string, version: string): string | undefined => {
    const one = `${part}@${version}`;
    if (!isThere(one)) {
      if (tries) return undefined;
      throw new Problem(`${tag} needs ${one}, which isn't public yet. Send that first.`);
    }
    must("fetch", "--quiet", "--depth", "1", "origin", `refs/tags/${one}:refs/tags/${one}`);
    const said = must("for-each-ref", "--format=%(contents)", `refs/tags/${one}`);
    return /^(sha512-\S+)/m.exec(said)?.[1];
  };
  writePublic(repository, copy, printOf);
  must("add", "--all");
  must("commit", "--quiet", "--allow-empty", "-m", `${tag}\n\n${whatChanged(repository)}`);
  const prints = packages.map(({ file, content }) => `${fingerprint(content)}  ${file}`);
  must("tag", "--annotate", tag, "-m", `${tag}\n\n${prints.join("\n")}`);
  // The packages go to a place of their own, which nobody gets with the code. The action clears it away.
  must("switch", "--quiet", "--orphan", "packages");
  for (const { file, content } of packages) writeFileSync(join(copy, file), content);
  must("add", "--all");
  must("commit", "--quiet", "-m", tag);
  const pushed = git(
    "push",
    "--quiet",
    "--atomic",
    ...(tries ? ["--dry-run"] : []),
    "origin",
    `${tag}^{commit}:refs/heads/main`,
    `refs/tags/${tag}`,
    `HEAD:refs/packages/${tag}`,
  );
  if (pushed.ok) return true;
  if (/fetch first|non-fast-forward|cannot lock ref|stale info/.test(pushed.output))
    return undefined;
  throw new Problem(pushed.output);
}

const pathOf = (address: string): string => new URL(address).pathname;

/** Git in an empty folder, with the author of the public copy and the key that may push there. */
function gitWithKey(folder: string) {
  const [copy, own, known] = ["copy", "key", "known"].map((name) => join(folder, name)) as [
    string,
    string,
    string,
  ];
  mkdirSync(copy);
  writeFileSync(own, `${key?.trim()}\n`, { mode: 0o600 });
  writeFileSync(known, `[${HOST.replace(":", "]:")} ${HOST_KEY}\n`);
  const [, name = "", mail = ""] = /^(.+) <(.+)>$/.exec(author as string) ?? [];
  const settings = [
    `core.sshCommand=ssh -i ${own} -o IdentitiesOnly=yes -o UserKnownHostsFile=${known} -o StrictHostKeyChecking=yes`,
    `user.name=${name}`,
    `user.email=${mail}`,
  ].flatMap((setting) => ["-c", setting]);
  const git = (...args: string[]) => attempt(copy, "git", ...settings, ...args);
  const must = (...args: string[]) => {
    const { ok, output } = git(...args);
    if (!ok) throw new Problem(`git ${args[0]}: ${output}`);
    return output;
  };
  return { copy, git, must };
}

type PrintOf = (part: string, version: string) => string | undefined;

/** The public copy with this part as it is now. What it no longer has goes there too. */
export function writePublic(repository: Repository, folder: string, printOf: PrintOf): void {
  const place = join(folder, "packages", repository.part);
  rmSync(place, { recursive: true, force: true });
  for (const [file, content] of publicFiles(repository)) {
    mkdirSync(dirname(join(place, file)), { recursive: true });
    writeFileSync(join(place, file), content);
  }
  // All of this folder comes from here, so what was renamed doesn't stay beside its new form.
  rmSync(join(folder, ".github"), { recursive: true, force: true });
  writeFiles(folder, aroundAll());
  const copy = new Repository(place);
  if (copy.has(LOCKFILE)) copy.write(LOCKFILE, withPrints(copy.read(LOCKFILE), printOf));
  // A longer name can move a line, and the public copy is held to the same layout.
  run(
    place,
    process.execPath,
    program("oxfmt"),
    "--write",
    "--no-error-on-unmatched-pattern",
    "src",
    "tests",
  );
  // The framework itself speaks for all parts, so its first page is that of the public copy.
  if (repository.part === identity.framework)
    writeFileSync(join(folder, "README.md"), copy.read("README.md"));
  writeFileSync(join(folder, "packages/README.md"), listOf(folder));
  writeFileSync(join(folder, "packages.json"), `${JSON.stringify(versionsIn(folder), null, 2)}\n`);
}

const partsIn = (folder: string): Manifest[] =>
  readdirSync(join(folder, "packages"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map(({ name }) => new Repository(join(folder, "packages", name)).manifest);

const notFirst = ({ name }: Manifest) => Number(name !== identity.framework);

/** The page of the folder with all parts: the framework first, then the others by name. */
function listOf(folder: string): string {
  const rows = partsIn(folder)
    .toSorted((a, b) => notFirst(a) - notFirst(b) || a.name.localeCompare(b.name))
    .map(({ name, version, description = "" }) => {
      const part = name.slice(
        name.startsWith(identity.publicPrefix) ? identity.publicPrefix.length : 0,
      );
      return `| [${part}](${part}) | ${version} | ${description.replace(/\.$/, "")} |`;
    });
  return `# All packages\n\n\`${identity.framework}\` is the one you install, and it brings the ones it needs. The add-ons you choose yourself: [how to add one](${identity.site}/docs/add-ons).\n\n| Package | Version | What it does |\n| --- | --- | --- |\n${rows.join("\n")}\n`;
}

/** Which version of each part goes together: the framework names those it was tested with, of the others it is the newest. */
function versionsIn(folder: string): Record<string, string> {
  const parts = partsIn(folder);
  const tested = parts.find(({ name }) => name === identity.framework)?.dependencies ?? {};
  return Object.fromEntries(parts.map(({ name, version }) => [name, tested[name] ?? version]));
}

/** Our packages have other names in public, and so other fingerprints. */
function withPrints(lockfile: string, printOf: PrintOf): string {
  const { framework, publicPrefix } = identity;
  const ours = new RegExp(
    `^( {2}'?(?:${publicPrefix}([\\w-]+)|${framework})@([^:'(]+)'?:\\n {4}resolution: \\{integrity: )([^,}]+)`,
    "gm",
  );
  return lockfile.replace(
    ours,
    (_, before: string, part: string | undefined, version: string, home: string) =>
      `${before}${printOf(part ?? framework, version) ?? home}`,
  );
}

/** The lines of this version in the changelog. The numbers behind them belong to changes at home. */
export function whatChanged(repository: Repository): string {
  const [, lines = ""] =
    repository
      .read("CHANGELOG.md")
      .split(/^## /m)
      .map((entry) => /^(\S+)\n([^]*)$/.exec(entry))
      .find((entry) => entry?.[1] === repository.manifest.version)
      ?.slice(1) ?? [];
  return lines.replaceAll(/ \(#\d+\)$/gm, "").trim();
}
