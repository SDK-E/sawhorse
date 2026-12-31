import { appendFileSync } from "node:fs";
import { dock, repositoryPath, type Pull } from "../dock.ts";
import { privateIn } from "../public.ts";
import type { Repository } from "../repository.ts";
import { Problem, attempt, run } from "../shell.ts";
import { readTitle } from "../versions.ts";

/** What was put together: the newest main, and the newest commit of the change. */
export interface Joined {
  base: string;
  head: string;
}

const MACHINE_WRITES = "CHANGELOG.md";
const LOCKFILE = "pnpm-lock.yaml";

export async function pullOf(part: string, number: string | number): Promise<Pull> {
  const pull = await dock<Pull>("GET", `${repositoryPath(part)}/pulls/${number}`);
  if (!pull) throw new Problem(`There is no pull request ${number} in ${part}.`);
  return pull;
}

/**
 * Lays a change on top of the newest main, in this folder, without saving it. So what is tested is
 * what will be on main, and not what was there when the change was begun.
 */
export function join(repository: Repository, number: string): Joined {
  const { folder } = repository;
  run(
    folder,
    "git",
    "fetch",
    "--quiet",
    "--force",
    "--tags",
    "origin",
    "+refs/heads/main:refs/remotes/origin/main",
  );
  run(folder, "git", "fetch", "--quiet", "origin", `+refs/pull/${number}/head:refs/maker/change`);
  run(folder, "git", "checkout", "--quiet", "--force", "--detach", "origin/main");
  const merged = attempt(
    folder,
    "git",
    "-c",
    "user.name=maker",
    "-c",
    "user.email=maker@localhost",
    "merge",
    "--squash",
    "refs/maker/change",
  );
  if (!merged.ok) settle(repository, merged.output);
  if (run(folder, "git", "diff", "--cached", "--name-only", "--", MACHINE_WRITES)) {
    throw new Problem(
      `${MACHINE_WRITES} is written by the machine when a change lands. Take yours out.`,
    );
  }
  return {
    base: run(folder, "git", "rev-parse", "origin/main"),
    head: run(folder, "git", "rev-parse", "refs/maker/change"),
  };
}

/** Two changes met. The list of exact versions is made again by pnpm; anything else needs a mind. */
function settle(repository: Repository, said: string): void {
  const { folder } = repository;
  const met = run(folder, "git", "diff", "--name-only", "--diff-filter=U")
    .split("\n")
    .filter(Boolean);
  if (met.length === 0) throw new Problem(said);
  const others = met.filter((file) => file !== LOCKFILE);
  if (others.length > 0) {
    // Back to a clean main: whoever reports this must be able to read package.json.
    run(folder, "git", "reset", "--quiet", "--hard", "origin/main");
    throw new Problem(
      `COLLISION in ${others.join(", ")}: main changed the same lines meanwhile. ` +
        `Run "git fetch origin && git merge origin/main" and repair them. If ${LOCKFILE} met too: ` +
        `"git checkout origin/main -- ${LOCKFILE}". Then "pnpm install", commit, and send again.`,
    );
  }
  run(folder, "git", "checkout", "--quiet", "origin/main", "--", LOCKFILE);
  run(folder, "pnpm", "install", "--lockfile-only", "--ignore-scripts", "--no-frozen-lockfile");
  run(folder, "git", "add", LOCKFILE);
}

/** For the machine that tests: joins, and tells the next job what it joined. */
export async function joinForCheck(repository: Repository, number: string): Promise<void> {
  const { title } = await pullOf(repository.part, number);
  readTitle(title);
  const [found] = privateIn(title);
  if (found)
    throw new Problem(`The title ${found}. It goes into the changelog, and strangers read that.`);
  const { base, head } = join(repository, number);
  const outputs = process.env["GITHUB_OUTPUT"];
  if (outputs) appendFileSync(outputs, `base=${base}\nhead=${head}\n`);
  console.log(`Joined ${head.slice(0, 8)} with main at ${base.slice(0, 8)}.`);
}
