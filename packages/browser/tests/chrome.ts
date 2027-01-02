import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";

const USUAL = ["/usr/bin/chromium", "/usr/bin/google-chrome", "/opt/google/chrome/chrome"];
/** The machine that builds has none of its own. Fetched once, before the tests begin. */
export default function setup(): void {
  if (USUAL.some((file) => existsSync(file))) return;
  const cli = join(dirname(createRequire(import.meta.url).resolve("playwright-core")), "cli.js");
  execFileSync(process.execPath, [cli, "install", "--with-deps", "--only-shell", "chromium"], {
    stdio: "ignore",
  });
}
