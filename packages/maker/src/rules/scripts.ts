import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Repository } from "../repository.ts";
import type { Rule } from "./index.ts";

const AT_INSTALL = ["preinstall", "install", "postinstall"];

/**
 * A package may bring a script that runs when it is installed. pnpm runs none that nobody decided on, and
 * the next clean install stops at it: then no change lands any more, not even the repair. So the change
 * that brings such a package says yes or no to it. The packages themselves are read, since the road
 * installs a change without scripts, and pnpm then says nothing about them.
 */
export const scripts: Rule = {
  name: "scripts",
  askedBy: "whoever could no longer install a part, 31 December 2026",
  find(repository) {
    const decided = decidedIn(repository);
    return withScripts(repository.folder)
      .filter((name) => !decided.has(name))
      .map(
        (name) =>
          `${name} brings an install script and nobody decided on it. Under allowBuilds in pnpm-workspace.yaml write "${name}": false, or true if nothing works without it. Then pnpm install.`,
      );
  },
};

function withScripts(folder: string): string[] {
  const installed = join(folder, "node_modules/.pnpm");
  const packages = globSync("*/node_modules/{*,@*/*}/package.json", { cwd: installed });
  const names = packages.flatMap((file) => {
    const { name, scripts: has = {} } = JSON.parse(readFileSync(join(installed, file), "utf8")) as {
      name?: string;
      scripts?: Record<string, string>;
    };
    return name && AT_INSTALL.some((script) => has[script]) ? [name] : [];
  });
  return [...new Set(names)].toSorted();
}

/** The names under allowBuilds, each with its yes or no. */
function decidedIn(repository: Repository): Set<string> {
  if (!repository.has("pnpm-workspace.yaml")) return new Set();
  const [, block = ""] =
    /^allowBuilds:\n((?:[ ]+.*\n?)*)/m.exec(repository.read("pnpm-workspace.yaml")) ?? [];
  const lines = block.matchAll(/^ +["']?([^"'\s]+?)["']?: *(?:true|false) *$/gm);
  return new Set([...lines].map(([, name]) => name!));
}
