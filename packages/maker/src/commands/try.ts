import { cpSync, existsSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Browser, Page } from "playwright-core";
import { packageName } from "../identity.ts";
import type { Repository } from "../repository.ts";
import { Problem, attemptBeside, run } from "../shell.ts";
import {
  addOnsOf,
  STARTERS,
  TRIALS,
  frameworkIn,
  makeProject,
  must,
  remove,
  start,
  type Packed,
  type Running,
} from "../try/project.ts";
import { openBrowser } from "../try/browser.ts";
import { stay } from "../try/stay.ts";
import { NAME as FILLED, upgrade } from "../try/upgrade.ts";
import { visit } from "../try/visitor.ts";
import { build } from "./publish.ts";

/** What people install themselves. What lies below reaches them only with the framework, and is tried with it. */
const INSTALLED_FROM = 4;
const AT_ONCE = 2;
/** Some faults only show after a while. */
const STAY = 180;

/** Packs what lies here, makes every project that uses it as a stranger would, and goes through each in a browser. */
export async function tryOut(
  repository: Repository,
  only: string[] = [],
  pictures?: string,
): Promise<void> {
  const { folder, part } = repository;
  if (repository.floor < INSTALLED_FROM) return;
  const names = only.length ? only : projectsWith(part);
  if (names.length === 0) return console.log(`No project to try ${part} in yet.`);
  const began = Date.now();
  const top = mkdtempSync(join(tmpdir(), "stranger-"));
  const browser = await openBrowser();
  try {
    build(repository);
    run(folder, "pnpm", "pack", "--pack-destination", top);
    const packed = {
      part,
      file: join(top, readdirSync(top).find((file) => file.endsWith(".tgz")) as string),
    };
    const cli = frameworkIn(top, packed, repository.read(".npmrc"));
    const wrong: string[] = [];
    const live: Live[] = [];
    const waiting = names.filter((name) => name !== FILLED);
    const next = async (): Promise<void> => {
      for (let name = waiting.shift(); name; name = waiting.shift())
        wrong.push(...(await tryOne(browser, cli, name, packed, { pictures, live })));
    };
    try {
      await Promise.all(Array.from({ length: AT_ONCE }, next));
      if (part === "sawhorse" && (only.length === 0 || only.includes(FILLED)))
        wrong.push(...(await upgrade(cli, packed)));
      // All at once, so that it takes one while and not seven.
      if (wrong.length === 0) wrong.push(...(await stayIn(live)));
    } finally {
      await Promise.all(live.map(({ running }) => running.stop()));
    }
    if (wrong.length > 0) throw new Problem(`as a stranger installs it:\n${wrong.join("\n")}`);
  } finally {
    await browser.close();
    remove(top);
  }
  console.log(
    `${part}: opened as a stranger would, in ${names.join(", ")} (${Math.round((Date.now() - began) / 1000)} s).`,
  );
}

/** The framework is in all of them, an add-on in those that name it. */
function projectsWith(part: string): string[] {
  if (part === "sawhorse") return [...STARTERS, ...TRIALS];
  const has = TRIALS.filter((name) => addOnsOf(name)[packageName(part)]);
  return part === "accounts" ? ["web", "api", ...has] : has;
}

/** A project that goes on running, for the visitors. */
interface Live {
  name: string;
  running: Running;
}
const stayIn = async (live: Live[]): Promise<string[]> =>
  (
    await Promise.all(
      live.map(async ({ name, running }) =>
        (await stay(running, ["/"], STAY)).map((what) => `${name} ${what}`),
      ),
    )
  ).flat();

async function tryOne(
  browser: Browser,
  cli: string,
  name: string,
  packed: Packed,
  { pictures, live }: { pictures: string | undefined; live: Live[] },
): Promise<string[]> {
  try {
    const folder = await makeProject(cli, name, packed);
    const sawhorse = (...args: string[]) =>
      attemptBeside(folder, process.execPath, "node_modules/sawhorse/dist/cli.js", ...args);
    must(name, await attemptBeside(folder, "pnpm", "check"));
    must(name, await sawhorse("build"));
    if (existsSync(join(folder, "src/seed.ts"))) must(name, await sawhorse("seed"));
    // What was put in to build with is there for visitors too.
    for (const [from, to] of [
      ["data", ".live"],
      ["files", ".files"],
    ] as const)
      if (existsSync(join(folder, ".sawhorse", from)))
        cpSync(join(folder, ".sawhorse", from), join(folder, to), { recursive: true });
    const wrong: string[] = [];
    for (const how of ["start", "dev"] as const) {
      const running = await start(folder, how);
      const look = async (page: Page, path: string) => {
        const file = `${name}-${how}${path.replaceAll("/", "-")}.png`;
        if (pictures) await page.screenshot({ path: join(pictures, file), fullPage: true });
      };
      try {
        wrong.push(...(await visit(browser, running, how === "dev", look)));
        if (!running.lives())
          wrong.push(`ended by itself (${how}):\n${running.said().slice(-1500)}`);
      } catch (error) {
        wrong.push(
          running.lives()
            ? `could not be gone through (${how}): ${(error as Error).message}`
            : `ended by itself (${how}):\n${running.said().slice(-1500)}`,
        );
      } finally {
        if (how === "start" && running.lives()) live.push({ name, running });
        else await running.stop();
      }
    }
    return wrong.map((what) => `${name} ${what}`);
  } catch (error) {
    return [`${name}: ${(error as Error).message}`];
  }
}
