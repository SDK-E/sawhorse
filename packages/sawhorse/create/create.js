#!/usr/bin/env node
// `pnpm dlx github:SDK-E/sawhorse my-app` is `sawhorse new my-app`, always of the newest version.
// pnpm holds back what is younger than a day, and on the first day it silently takes the oldest there is.
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const NAME = "sawhorse";
const windows = { shell: process.platform === "win32" };
const own = createRequire(import.meta.url).resolve(`${NAME}/package.json`);
const { version } = JSON.parse(readFileSync(own, "utf8"));
const newest = execFileSync("pnpm", ["view", NAME, "version"], { encoding: "utf8", ...windows }).trim();
if (newest === version) {
  process.argv.splice(2, 0, "new");
  await import(`${NAME}/cli`);
} else {
  const run = ["--config.minimumReleaseAge=0", `--package=${NAME}@${newest}`, "dlx", "sawhorse", "new"];
  const { status } = spawnSync("pnpm", [...run, ...process.argv.slice(2)], { stdio: "inherit", ...windows });
  process.exitCode = status ?? 1;
}
