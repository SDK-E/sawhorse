import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { onTestFinished } from "vitest";
import { Repository } from "../src/repository.ts";
import { keptAlike } from "../src/rules/kept-alike.ts";
import { run } from "../src/shell.ts";
import { skeleton, writeFiles } from "../src/skeleton.ts";

export function scratchFolder(): string {
  const folder = mkdtempSync(join(tmpdir(), "maker-"));
  onTestFinished(() => rmSync(folder, { recursive: true, force: true }));
  return folder;
}

/** An empty part as Maker makes it, on floor 2, without its packages. */
export function emptyPart(folder = scratchFolder()): Repository {
  writeFiles(
    folder,
    skeleton("part", { part: "sample", floor: 2, says: "A sample.", maker: "0.1.0" }),
  );
  const repository = new Repository(folder);
  writeFiles(folder, keptAlike(repository));
  repository.write("pnpm-lock.yaml", "lockfileVersion: '9.0'\n");
  git(folder, "init", "--quiet", "--initial-branch", "main");
  commit(folder, "chore: sample");
  return repository;
}

export function git(folder: string, ...args: string[]): string {
  return run(folder, "git", "-c", "user.name=Ada", "-c", "user.email=ada@example.test", ...args);
}

export function commit(folder: string, message: string): void {
  git(folder, "add", "--all");
  git(folder, "commit", "--quiet", "--message", message);
}
