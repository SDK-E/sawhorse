import { availableParallelism } from "node:os";
import { join } from "node:path";
import { makerFolder } from "../identity.ts";
import type { Repository } from "../repository.ts";
import { rules } from "../rules/index.ts";
import { Problem, attemptBeside, type Outcome } from "../shell.ts";
import { program } from "../program.ts";

/** What an AI has to read when something is red. More than this never helped to repair it. */
const LINES_SHOWN = 60;
/**
 * So many files of tests run at once, at most. Each may hold a database of its own, up to 850 MB: on
 * a machine with sixteen threads they took more than the 8 GB a job has, and some were ended by it.
 */
const MOST_AT_ONCE = 5;

/** One thread stays free, as Vitest does it by itself. */
export const atOnce = (threads: number): number => Math.min(MOST_AT_ONCE, Math.max(1, threads - 1));

function tools(folder: string, repair: boolean): Record<string, () => Promise<Outcome>> {
  const node = (...args: string[]) => attemptBeside(folder, process.execPath, ...args);
  const lint = [
    "-c",
    join(makerFolder, "oxlint.json"),
    "--deny-warnings",
    ...(repair ? ["--fix"] : []),
  ];
  return {
    types: () => node(program("typescript/package.json", "tsc"), "--noEmit"),
    // What a release writes besides, the type files, fails for reasons of its own.
    build: () =>
      node(
        program("typescript/package.json", "tsc"),
        "--project",
        "tsconfig.build.json",
        "--declaration",
        "--noEmit",
      ),
    mistakes: () => node(program("oxlint"), ...lint, "src", "tests"),
    layout: () => node(program("oxfmt"), repair ? "--write" : "--check", "src", "tests"),
    tests: () =>
      node(
        program("vitest/package.json", "vitest"),
        "run",
        "--dir",
        "tests",
        "--reporter=agent",
        "--testTimeout=20000",
        `--maxWorkers=${atOnce(availableParallelism())}`,
      ),
  };
}

/** All the rules, then the tools side by side. Green says one line; red says only what is red. */
export async function check(repository: Repository, repair = false): Promise<void> {
  const broken = rules.flatMap((rule) =>
    rule.find(repository).map((found) => `${rule.name}: ${found}`),
  );
  const outcomes = await Promise.all(
    Object.entries(tools(repository.folder, repair)).map(async ([name, start]) => ({
      name,
      ...(await start()),
    })),
  );
  const red = outcomes.filter((outcome) => !outcome.ok);
  const said = [...broken, ...red.map(({ name, output }) => `${name}:\n${lastLines(output)}`)];
  if (said.length > 0) throw new Problem(said.join("\n\n"));
  console.log(
    `${repository.part}: green (${rules.length} rules, ${outcomes.map(({ name }) => name).join(", ")}).`,
  );
}

function lastLines(text: string): string {
  const lines = text.split("\n");
  const left = lines.length - LINES_SHOWN;
  return left > 0 ? [`(${left} lines before)`, ...lines.slice(-LINES_SHOWN)].join("\n") : text;
}
