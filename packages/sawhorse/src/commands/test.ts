import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { SawhorseError } from "@sdk-e/sawhorse-core";
import { ownCache, loadOnce } from "../load.ts";
import { settingUp } from "../develop/setup.ts";
import { viteConfig } from "../vite.ts";

/** Runs the tests of the project with Vitest: each file with the whole project, on a database of its own in memory. */
export async function test(root: string, words: string[], watch: boolean): Promise<number | void> {
  let vitest: typeof import("vitest/node");
  try {
    const { resolve } = createRequire(join(root, "package.json"));
    vitest = await import(pathToFileURL(resolve("vitest/node")).href);
  } catch {
    throw new SawhorseError("not_configured", "Vitest runs the tests. Run: pnpm add -D vitest");
  }
  const setup = join(root, ".sawhorse/tests.ts");
  mkdirSync(join(root, ".sawhorse"), { recursive: true });
  writeFileSync(setup, settingUp(root, await loadOnce(root)));
  const { plugins: _, ...vite } = viteConfig({ root, dev: true, things: () => [] });
  const running = await vitest.startVitest(
    "test",
    words,
    {
      root,
      config: false,
      watch,
      include: ["{src,tests}/**/*.test.{ts,tsx}"],
      setupFiles: [setup],
      // The framework is one copy, for the tests and for what they test.
      server: { deps: { external: [/\/dist\//, /node_modules/] } },
      hookTimeout: 30_000,
      testTimeout: 30_000,
    },
    { ...vite, ...ownCache(root) },
  );
  if (watch) return undefined;
  await running.close();
  return process.exitCode ? 1 : 0;
}
