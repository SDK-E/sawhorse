import { createRequire } from "node:module";
import { join } from "node:path";
import { chromium, type Browser } from "playwright-core";
import { attempt, run } from "../shell.ts";

/** The browser of this machine, or one that is brought here. */
export async function openBrowser(): Promise<Browser> {
  const args = ["--no-sandbox"];
  const here = ["google-chrome", "chromium"].find(
    (name) => attempt("/", "sh", "-c", `command -v ${name}`).ok,
  );
  if (here)
    return chromium.launch({ args, executablePath: run("/", "sh", "-c", `command -v ${here}`) });
  const cli = join(
    createRequire(import.meta.url).resolve("playwright-core/package.json"),
    "../cli.js",
  );
  run("/", process.execPath, cli, "install", "--with-deps", "--only-shell", "chromium");
  return chromium.launch({ args });
}
