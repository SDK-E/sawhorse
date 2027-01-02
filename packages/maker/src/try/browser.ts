import { globSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { join } from "node:path";
import { chromium, type Browser } from "playwright-core";
import { attempt, run } from "../shell.ts";

/** Where Chrome lies on this machine. Where there is none, a small one is brought. */
export function chromeHere(): string {
  for (const name of ["google-chrome", "chromium"])
    if (attempt("/", "sh", "-c", `command -v ${name}`).ok)
      return run("/", "sh", "-c", `command -v ${name}`);
  const cli = join(
    createRequire(import.meta.url).resolve("playwright-core/package.json"),
    "../cli.js",
  );
  run("/", process.execPath, cli, "install", "--with-deps", "--only-shell", "chromium");
  const kept = process.env["PLAYWRIGHT_BROWSERS_PATH"] ?? join(homedir(), ".cache/ms-playwright");
  const [found] = globSync("chromium_headless_shell-*/*/chrome-headless-shell", { cwd: kept })
    .toSorted()
    .toReversed();
  if (!found) throw new Error(`Chrome was brought, and isn't in ${kept}.`);
  return join(kept, found);
}

/** The browser of this machine, which opens what was made as a visitor would. */
export const openBrowser = (): Promise<Browser> =>
  chromium.launch({ args: ["--no-sandbox"], executablePath: chromeHere() });
