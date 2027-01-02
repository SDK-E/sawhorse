import { spawnSync } from "node:child_process";
import { existsSync, globSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative, resolve } from "node:path";
import { SawhorseError } from "@sdk-e/sawhorse-core";
import { MOVES, type Move } from "../develop/moves.ts";
import { lineAt } from "../develop/nulls.ts";
import { loadOnce } from "../load.ts";
import { bold, dim, problemLines, NO, YES } from "../terminal.ts";
import { installWith, managerOf } from "./new.ts";

interface Manifest {
  name: string;
  version: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  /** Versions that did harm, each with what it did. */
  withdrawn?: Record<string, string>;
}
const OWN = join(import.meta.dirname, "../..");
const US = "sawhorse";
/** Where they come from until they are on npm. */
const FROM = "github:SDK-E/sawhorse";
const manifestOf = (folder: string): Manifest =>
  JSON.parse(readFileSync(join(folder, "package.json"), "utf8"));
const { name: PACKAGE, withdrawn = {} } = manifestOf(OWN);
const OURS = "@sdk-e/sawhorse-";

/** Whether `a` is a later version than `b`. */
export function later(a: string, b: string): boolean {
  const [one, other] = [a, b].map((it) => it.replace(/^\D+/, "").split(/\D+/).map(Number));
  const at = one!.findIndex((it, i) => it !== other![i]);
  return at >= 0 && one![at]! > (other![at] ?? 0);
}

/** Stops before a version that did harm gets into a project. */
export function refuse(version: string): void {
  const why = withdrawn[version];
  if (why)
    throw new SawhorseError("invalid_input", `Don't use ${version}. ${why} Take the newest one.`);
}

/** Takes a project, and those joined to it, to the newest version. */
export async function upgrade(root: string, wanted = "latest"): Promise<number> {
  const manager = managerOf();
  const shell = process.platform === "win32";
  const settings = join(root, "pnpm-workspace.yaml");
  // Our packages lie in the project. A registry isn't asked then: it may know somebody else's under our name.
  if (existsSync(settings) && /^ +"?sawhorse"?: *"?file:/m.test(readFileSync(settings, "utf8"))) {
    const args = ["--config.dlxCacheMaxAge=0", "dlx", FROM, "upgrade", wanted];
    return spawnSync(manager, args, { cwd: root, stdio: "inherit", shell }).status ?? 1;
  }
  const ask = (name: string, what: string) => {
    const args = ["view", name, what, "--json"];
    const { stdout, stderr } = spawnSync(manager, args, { cwd: root, encoding: "utf8", shell });
    if (stdout.trim() && !/"error"/.test(stdout)) return JSON.parse(stdout);
    throw new SawhorseError("provider_unavailable", `${name} isn't found: ${stderr || stdout}`);
  };
  const version: string = ask(`${PACKAGE}@${wanted}`, "version");
  refuse(version);
  const brings: Record<string, string> = ask(`${PACKAGE}@${version}`, "dependencies");
  const versionOf = (name: string): string =>
    name === PACKAGE ? version : (brings[name] ?? ask(`${name}@latest`, "version"));
  const folders = await foldersOf(root);
  const before = folders.map((folder) => versionIn(folder));
  for (const folder of folders) {
    const changed = [...raise(folder, versionOf), ...release(folder, brings)];
    const where = relative(root, folder) || ".";
    console.log(`  ${changed.length > 0 ? bold(where) : `${where} ${dim("is up to date")}`}`);
    for (const line of changed) console.log(`    ${line}`);
    if (changed.length > 0) installWith(manager, folder);
  }
  // The new version does the rest, because only it knows what it changed.
  const ends = folders.map((folder, i) => {
    const cli = join(dirname(createRequire(join(folder, "package.json")).resolve(US)), "cli.js");
    const args = [cli, "upgrade", "--from", before[i]!];
    return spawnSync(process.execPath, args, { cwd: folder, stdio: "inherit" }).status ?? 1;
  });
  const oldest = before.reduce((a, b) => (later(a, b) ? b : a));
  news(root, oldest);
  return Math.max(...ends);
}

/** The folders to upgrade: the project and those joined to it from a folder. A project that doesn't start is upgraded alone, which may repair it. */
async function foldersOf(root: string): Promise<string[]> {
  const parts = await loadOnce(root).then(
    ({ config }) => config.parts.map(({ dir }) => resolve(root, dir)),
    () => [],
  );
  const mine = parts.filter((dir) => !dir.includes("node_modules"));
  return [...new Set([root, ...mine])].filter((dir) => existsSync(join(dir, "package.json")));
}

function versionIn(folder: string): string {
  const { devDependencies, dependencies } = manifestOf(folder);
  const said = { ...devDependencies, ...dependencies }[US] ?? "";
  return /@?(\d[^@]*)$/.exec(said)?.[1] ?? "0.0.0";
}

/** Writes the new versions down. What leads to a folder stays. */
function raise(folder: string, versionOf: (name: string) => string): string[] {
  const file = join(folder, "package.json");
  let text = readFileSync(file, "utf8");
  const said = manifestOf(folder);
  const changed: string[] = [];
  for (const [key, spec] of Object.entries({ ...said.devDependencies, ...said.dependencies })) {
    const [, name = key, sign = "", had = ""] = /^(?:npm:(.+)@)?([\^~]?)(\d.*)$/.exec(spec) ?? [];
    if ((name !== PACKAGE && !name.startsWith(OURS)) || !had) continue;
    const now = versionOf(name);
    if (!later(now, had)) continue;
    const next = spec.replace(`${sign}${had}`, `${sign}${now}`);
    text = text.replace(`"${key}": "${spec}"`, `"${key}": "${next}"`);
    changed.push(`${key} ${dim(had)} ${now}`);
  }
  if (changed.length > 0) writeFileSync(file, text);
  return changed;
}

/** Takes out versions of our parts that somebody forced, once the new one brings them or a later one. */
function release(folder: string, brings: Record<string, string>): string[] {
  const changed: string[] = [];
  for (const file of ["package.json", "pnpm-workspace.yaml"].map((one) => join(folder, one))) {
    if (!existsSync(file)) continue;
    const text = readFileSync(file, "utf8");
    const [head, list] = text.split(/(?<="?overrides"?:.*\n)/);
    if (!list) continue;
    const kept = list.replace(
      /^\s+["']?(@[\w-]+\/[\w-]+)["']?: *["']?(\d[\d.]*)["']?,?\n/gm,
      (line, name, had) => {
        if (!brings[name] || later(had, brings[name])) return line;
        changed.push(`${name} ${dim(`${had} was forced, no longer needed`)}`);
        return "";
      },
    );
    const next = `${head}${kept}`.replace(/^overrides:.*\n(?!\s)/m, "").replace(/,(\s*\})/g, "$1");
    if (kept !== list) writeFileSync(file, next);
  }
  return changed;
}

/** The places of one change. What it can write itself is written. */
function moved(root: string, { find, to, look }: Move, texts: Map<string, string>): string[] {
  const seen = look?.(texts).map((one) => `${one.file}:${one.line} ${dim(one.says)}`) ?? [];
  const at = [...(find ? texts : [])].flatMap(([file, text]) => {
    const lines = [...text.matchAll(find!)].map(({ index }) => lineAt(text, index));
    if (to !== undefined && lines.length > 0) {
      texts.set(file, text.replace(find!, to));
      writeFileSync(join(root, file), texts.get(file)!);
    }
    return lines.map((line) => `${file}:${line}`);
  });
  return [...at, ...seen];
}

/** `upgrade --from`, run by the new version: changes what it can in the files, and prints what is left to do. */
export function arrive(root: string, from: string, moves = MOVES): number {
  const { version } = manifestOf(OWN);
  const files = globSync(["src/**/*.{ts,tsx}", "tests/**/*.ts", "*.config.ts"], { cwd: root });
  const texts = new Map(files.map((file) => [file, readFileSync(join(root, file), "utf8")]));
  for (const move of moves.filter(({ since }) => later(since, from))) {
    const at = moved(root, move, texts);
    if (at.length === 0) continue;
    console.log(`\n  ${move.to === undefined ? NO : YES} ${move.says}`);
    for (const one of at) console.log(`    ${one}`);
  }
  const compiler = join(root, "node_modules/typescript/bin/tsc");
  if (existsSync(compiler)) {
    const here = { cwd: root, encoding: "utf8" } as const;
    const { stdout, status } = spawnSync(process.execPath, [compiler, "--noEmit"], here);
    if (status !== 0) {
      const wrong = stdout.split("\n").filter((line) => /^\S/.test(line));
      console.log(`\n  ${NO} The types no longer fit. pnpm check says more:`);
      for (const line of wrong.slice(0, 20)) console.log(`    ${line.slice(0, 200)}`);
      return 1;
    }
    console.log(`\n  ${YES} The types fit.`);
  }
  console.log(problemLines(`On ${version}. Start pnpm dev again.`).replace(NO, YES));
  return 0;
}

/** Prints what is new since the old version. What one has to know, in bold in the list, comes first. */
function news(root: string, from: string): void {
  const lines = readFileSync(join(root, "node_modules/sawhorse/CHANGELOG.md"), "utf8")
    .split(/^## /m)
    .slice(1)
    .filter((part) => later(part.split("\n")[0]!, from))
    .flatMap((part) => part.match(/^- .*?(?= \(#\d+\)$|$)/gm) ?? [])
    .toSorted((a, b) => Number(b.startsWith("- **")) - Number(a.startsWith("- **")));
  if (lines.length > 0) console.log(`\n  New since ${from}:`);
  for (const line of lines.slice(0, 15)) console.log(`  ${line}`);
  if (lines.length > 15)
    console.log(dim(`  and ${lines.length - 15} more in node_modules/sawhorse/CHANGELOG.md`));
}
