#!/usr/bin/env node
// Our packages aren't on npm yet. This takes them from the releases of this repository and puts them
// into a project as files, so nothing there asks npm for a name of ours:
//
//   pnpm dlx github:SDK-E/sawhorse my-app              a new project
//   pnpm dlx github:SDK-E/sawhorse upgrade [version]   in a project: the newest packages, or those of a version
//   node start.mjs part core                          in a clone: what packages/core needs to be tested
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

const NAME = "sawhorse";
const PREFIX = "@sdk-e/sawhorse-";
const PATH = "SDK-E/sawhorse";
/** Where they lie in a project. They belong to it, and go into its repository. */
const PLACE = `vendor/${NAME}`;
const SETTINGS = "pnpm-workspace.yaml";

const stop = (says) => {
  console.error(`\n  ${says}\n`);
  process.exit(1);
};

async function get(address, missing) {
  const answer = await fetch(address).catch((error) => stop(`${address} can't be reached: ${error.cause ?? error}`));
  if (answer.status === 404) stop(missing);
  return answer.ok ? answer : stop(`${address} answered ${answer.status}. Try again in a minute.`);
}

/** GitHub keeps a file of a branch for five minutes, but never what Git itself asks: which commit is the newest. */
async function newest() {
  const answer = await fetch(`https://github.com/${PATH}.git/info/refs?service=git-upload-pack`).catch(() => undefined);
  const said = answer?.ok ? await answer.text() : "";
  return /([0-9a-f]{40}) refs\/heads\/main\n/.exec(said)?.[1] ?? "main";
}

/** Puts the packages into a folder. Gives the name and the version of each. */
async function bring(folder, version, also = () => false) {
  const ref = version ? `${NAME}@${version}` : await newest();
  const list = await get(`https://raw.githubusercontent.com/${PATH}/${ref}/packages.json`, `There is no version ${version}.`);
  const all = Object.entries(await list.json()).filter(([name]) => name !== `${PREFIX}maker` || also(name));
  const files = await Promise.all(
    all.map(async ([name, is]) => {
      const tag = `${name.replace(PREFIX, "")}@${is}`;
      const answer = await get(
        `https://github.com/${PATH}/releases/download/${encodeURIComponent(tag)}/${fileOf(name, is)}`,
        `The release ${tag} is being made right now. Try again in a few minutes.`,
      );
      return [fileOf(name, is), Buffer.from(await answer.arrayBuffer())];
    }),
  );
  rmSync(join(folder, PLACE), { recursive: true, force: true });
  mkdirSync(join(folder, PLACE), { recursive: true });
  for (const [file, content] of files) writeFileSync(join(folder, PLACE, file), content);
  return Object.fromEntries(all);
}

const fileOf = (name, version) => `${name.split("/").at(-1)}-${version}.tgz`;

/** Tells pnpm to take our packages from there, whoever asks for them. */
function lead(folder, versions) {
  const file = join(folder, SETTINGS);
  const lines = Object.entries(versions).map(([name, is]) => `  "${name}": file:${PLACE}/${fileOf(name, is)}\n`);
  const said = existsSync(file) ? `${readFileSync(file, "utf8").trimEnd()}\n` : "";
  const others = said.replace(new RegExp(`^ +"[^"]+": file:${PLACE}/.*\n`, "gm"), "");
  const text = /^overrides:\n/m.test(others) ? others : `${others}# From the releases of github.com/${PATH}: these packages aren't on npm yet.\noverrides:\n`;
  writeFileSync(file, text.replace(/^overrides:\n/m, (head) => head + lines.join("")));
}

function run(folder, command, args) {
  const { status } = spawnSync(command, args, {
    cwd: folder,
    stdio: "inherit",
    shell: command === "pnpm" && process.platform === "win32",
    env: { ...process.env, npm_config_user_agent: "pnpm" },
  });
  if (status !== 0) process.exit(status ?? 1);
}
const program = (folder) => join(folder, "node_modules", NAME, "dist/cli.js");

async function start(where, template) {
  if (!where) stop(`Say what it is called, as: pnpm dlx github:${PATH} my-app`);
  const folder = mkdtempSync(join(tmpdir(), `${NAME}-`));
  process.on("exit", () => rmSync(folder, { recursive: true, force: true }));
  const versions = await bring(folder);
  lead(folder, versions);
  const dependencies = { [NAME]: versions[NAME], react: "^19.3.1", "react-dom": "^19.3.1" };
  writeFileSync(join(folder, "package.json"), JSON.stringify({ private: true, dependencies }));
  run(folder, "pnpm", ["install", "--silent"]);

  // The framework writes the project. Our packages go into it before it is installed, and what it says comes last.
  process.env.npm_config_user_agent = "pnpm";
  const { create } = await import(pathToFileURL(join(folder, "node_modules", NAME, "dist/commands/new.js")).href);
  const { log } = console;
  const said = [];
  console.log = (line) => (said.length > 0 || line.includes("is ready") ? said.push(line) : log(line));
  await create(where, { install: false, template }).catch((error) => stop(error.message));
  console.log = log;
  cpSync(join(folder, "vendor"), join(where, "vendor"), { recursive: true });
  lead(resolve(where), versions);
  log("  pnpm brings what it needs …");
  run(resolve(where), "pnpm", ["install", "--silent"]);
  for (const line of said) if (!line.includes("pnpm install")) log(line);
}

async function upgrade(folder, version) {
  const file = join(folder, "package.json");
  if (!existsSync(program(folder))) stop("Run this in a project, after pnpm install.");
  const own = JSON.parse(readFileSync(join(folder, "node_modules", NAME, "package.json"), "utf8"));
  const versions = await bring(folder, version);
  lead(folder, versions);
  const text = Object.entries(versions).reduce(
    (now, [name, is]) => now.replace(new RegExp(`("${name}": ")[^"]*"`), (_, before) =>
      `${before}${name === NAME ? is : `file:${PLACE}/${fileOf(name, is)}`}"`),
    readFileSync(file, "utf8"),
  );
  writeFileSync(file, text);
  run(folder, "pnpm", ["install", "--no-frozen-lockfile"]);
  console.log(`\n  ${NAME} ${own.version} → ${versions[NAME]}`);
  run(folder, process.execPath, [program(folder), "upgrade", "--from", own.version]);
}

/** A part names its neighbours by version. Git keeps out of the change what this writes. */
async function part(name = "") {
  const folder = join(import.meta.dirname, "packages", name);
  if (!name || !existsSync(join(folder, "package.json"))) stop("Say which, as: node start.mjs part core");
  lead(folder, await bring(folder, undefined, () => true));
  run(folder, "git", ["update-index", "--skip-worktree", SETTINGS, "pnpm-lock.yaml"]);
  run(folder, "pnpm", ["install", "--no-frozen-lockfile"]);
}

const { positionals, values } = parseArgs({ allowPositionals: true, options: { template: { type: "string", short: "t" } } });
const [first, second] = positionals;
if (Number(process.versions.node.split(".")[0]) < 26) stop(`Node 26 or newer is needed. This is ${process.version}.`);
else if (first === "upgrade") await upgrade(resolve("."), second === "latest" ? undefined : second);
else if (first === "part") await part(second);
else await start(first, values.template);
