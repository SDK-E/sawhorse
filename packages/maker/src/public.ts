import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { identity } from "./identity.ts";
import {
  inPublic,
  lockfileInPublic,
  namesHome,
  packageInPublic,
  pageInPublic,
  withoutOwner,
} from "./names.ts";
import type { Repository } from "./repository.ts";
import { run } from "./shell.ts";
import { skeleton } from "./skeleton.ts";

/** What only the machine at home needs, or what the public copy says once for all parts. */
const AT_HOME =
  /^(\.npmrc|\.github\/.*|CONTRIBUTING\.md|SECURITY\.md|CODE_OF_CONDUCT\.md|create\/\.npmrc)$/;
export const LOCKFILE = "pnpm-lock.yaml";
export const NOT_TEXT = /\.(woff2?|png|jpe?g|gif|webp|ico|pdf)$/;

/** What nobody outside may read, whatever the project: keys, the folders of a person, and where the parts are made. */
const NEVER: readonly [string, RegExp][] = [
  [
    "a key",
    /-----BEGIN [A-Z ]*PRIVATE KEY|\b(?:gh[pousr]_|github_pat_|npm_|sk-ant-|xox[abp]-)[A-Za-z\d]{20,}|\bAKIA[A-Z\d]{16}\b/,
  ],
  ["the folder of a person", /\/(?:Users|home)\/(?!app\b|node\b|user\b)[a-z]\w+\//],
];

/** The files of a part that strangers read, by path, as they stand in its public copy. */
export function publicFiles(repository: Repository): Map<string, Buffer> {
  const { folder, manifest } = repository;
  const kept = (manifest.maker?.private ?? []).map((name) => `${name}/`);
  const files = run(folder, "git", "ls-files")
    .split("\n")
    .filter((file) => file && repository.has(file) && !AT_HOME.test(file))
    .filter((file) => !kept.some((name) => file.startsWith(name)));
  return new Map(files.map((file) => [file, contentOf(join(folder, file), file)]));
}

/** With the public names in it, and in the lockfile without the registry the parts came from. */
function contentOf(path: string, file: string): Buffer {
  const content = readFileSync(path);
  if (NOT_TEXT.test(file)) return content;
  return Buffer.from(publicForm(file)(content.toString()));
}

/** How a file of that name gets its public names. */
export function publicForm(file: string): (text: string) => string {
  if (file === LOCKFILE) return lockfileInPublic;
  if (file === "README.md") return pageInPublic;
  return /^(create\/)?package\.json$/.test(file) ? packageInPublic : inPublic;
}

/** The words of the machine's settings that a text holds, and what is never for strangers. */
export function privateIn(whole: string, file?: string): string[] {
  const text = withoutOwner(whole, file);
  const words = (process.env["FORBIDDEN_WORDS"] ?? "")
    .split(",")
    .map((word) => word.trim())
    .filter(Boolean);
  const said = words.length > 0 && new RegExp(String.raw`\b(${words.join("|")})\b`, "i").exec(text);
  return [
    ...(said ? [`says "${said[0]}"`] : []),
    ...(identity.host && text.includes(new URL(identity.host).host) ? ["says where we work"] : []),
    ...(namesHome(text) ? ["says a name that only holds at home"] : []),
    ...NEVER.filter(([, pattern]) => pattern.test(text)).map(([what]) => `holds ${what}`),
  ];
}

/** Each file with something private in it, in one sentence. The licence names its owner. */
export function privateFiles(files: Map<string, Buffer>): string[] {
  return [...files]
    .filter(([file]) => !/(^|\/)LICENSE$/.test(file) && !NOT_TEXT.test(file))
    .flatMap(([file, content]) =>
      privateIn(content.toString(), file).map((what) => `${file} ${what}. Strangers will read it.`),
    );
}

/** The files at the top of the public copy, around all parts. */
export function aroundAll(): Map<string, string> {
  const blank = { part: "", floor: 0, says: "", maker: "" };
  const licence = skeleton("alike", blank).get("LICENSE") as string;
  const npm = identity.npm ? skeleton("on-npm", blank) : [];
  return new Map(
    [...skeleton("public", blank), ...npm, ["LICENSE", licence]].map(([file, text]) => [
      file as string,
      inPublic(text as string),
    ]),
  );
}

/** All files under a folder, by path. */
export const filesIn = (folder: string): Map<string, Buffer> =>
  new Map(
    readdirSync(folder, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name))
      .map((file) => [file.slice(folder.length + 1), readFileSync(file)]),
  );
