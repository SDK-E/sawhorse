import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { dock, publishedVersions, repositoryPath, type Run } from "../dock.ts";
import { identity } from "../identity.ts";
import { Repository } from "../repository.ts";
import { keptAlike } from "../rules/kept-alike.ts";
import { Problem, run } from "../shell.ts";
import { skeleton, writeFiles, type Values } from "../skeleton.ts";
import { until } from "../until.ts";
import { check } from "./check.ts";

/** The only account that may write on main and publish. Builders send changes, and it lands them. */
const MACHINE = `${identity.owner}-machine`;

/** A new part, from nothing to its first version in the registry. */
export async function newPart(values: Omit<Values, "maker">, onlyHere: boolean): Promise<void> {
  const folder = join(process.cwd(), values.part);
  if (existsSync(folder)) throw new Problem(`There is a folder ${values.part} here already.`);
  const [maker] = await publishedVersions("maker");
  if (!maker)
    throw new Problem("Maker itself is not published yet. Run maker host in its repository.");
  const repository = await make(folder, { ...values, maker }).catch((error: unknown) => {
    rmSync(folder, { recursive: true, force: true });
    throw error;
  });
  if (onlyHere) return console.log(`Made ${values.part}, only here.`);
  await host(repository);
}

async function make(folder: string, values: Values): Promise<Repository> {
  writeFiles(folder, skeleton("part", values));
  const repository = new Repository(folder);
  writeFiles(folder, keptAlike(repository));
  run(folder, "git", "init", "--quiet", "--initial-branch", "main");
  run(folder, "pnpm", "install", "--ignore-scripts");
  await check(repository);
  run(folder, "git", "add", "--all");
  run(folder, "git", "commit", "--quiet", "--message", `chore: ${values.part}, as Maker makes it`);
  return repository;
}

/** Its place on the code host, with its walls, and its first version. */
export async function host(repository: Repository): Promise<void> {
  const { folder, part } = repository;
  const path = repositoryPath(part);
  await dock("POST", `orgs/${identity.owner}/repos`, {
    name: part,
    description: repository.manifest.description,
    private: true,
    default_branch: "main",
  });
  run(folder, "git", "remote", "add", "origin", `${identity.host}/${identity.owner}/${part}.git`);
  run(folder, "git", "push", "--quiet", "--set-upstream", "origin", "main");
  // Until the host has read the push, it takes the repository for an empty one and starts nothing.
  await until(
    `${part} to be read`,
    async () => (await dock<{ empty: boolean }>("GET", path))?.empty === false,
  );
  await settings(path);
  await dock("POST", `${path}/actions/workflows/change.yml/dispatches`, {
    ref: "main",
    inputs: {},
  });
  await until(`${part} to be published`, () => published(part, path));
  console.log(
    `Made ${part}: ${identity.host}/${identity.owner}/${part}, version ${(await publishedVersions(part))[0]}.`,
  );
}

async function settings(path: string): Promise<void> {
  await dock("PATCH", path, {
    has_wiki: false,
    has_projects: false,
    allow_merge_commits: false,
    allow_rebase: false,
    allow_rebase_explicit: false,
    allow_squash_merge: true,
    default_merge_style: "squash",
    allow_manual_merge: true,
    default_delete_branch_after_merge: true,
  });
  await dock("POST", `${path}/branch_protections`, {
    rule_name: "main",
    enable_push: true,
    enable_push_whitelist: true,
    push_whitelist_usernames: [MACHINE],
    enable_merge_whitelist: true,
    merge_whitelist_usernames: [MACHINE],
  });
  await dock("POST", `${path}/tag_protections`, {
    name_pattern: "v*",
    whitelist_usernames: [MACHINE],
  });
}

async function published(part: string, path: string): Promise<boolean> {
  const { workflow_runs: runs } = (await dock<{ workflow_runs: Run[] }>(
    "GET",
    `${path}/actions/runs?limit=1`,
  )) ?? {
    workflow_runs: [],
  };
  if (runs[0]?.conclusion === "failure")
    throw new Problem(`Its first run is red: ${runs[0].html_url}`);
  return (await publishedVersions(part)).length > 0;
}
