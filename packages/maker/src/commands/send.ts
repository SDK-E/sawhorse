import { dock, publishedVersions, repositoryPath, type Pull } from "../dock.ts";
import { readRed } from "../report.ts";
import type { Manifest, Repository } from "../repository.ts";
import { Problem, attempt, run } from "../shell.ts";
import { until } from "../until.ts";
import { readTitle } from "../versions.ts";
import { check } from "./check.ts";
import { pullOf } from "./join.ts";
import { test } from "./land.ts";

interface Words {
  title: string;
  why: string;
}

/** What was sent, and when: the machine may have said something about it before. */
export interface Sent {
  number: number;
  head: string;
  since: Date;
}

/** Sends the branch one stands on, and stays until it is landed and published, or red. */
export async function send(repository: Repository, words: Words): Promise<void> {
  const { part } = repository;
  readTitle(words.title);
  const branch = readyBranch(repository);
  await check(repository);
  const sent = await push(repository, branch, words);
  await until(`change ${sent.number}`, () => isLanded(part, sent));
  const { merge_commit_sha: commit, html_url: page } = await pullOf(part, sent.number);
  const version = versionAt(repository, commit as string);
  if (version) await until(`${part} ${version}`, () => isPublished(part, version, sent));
  console.log(`Landed ${page}, ${version ? `published as ${version}` : "nothing to publish"}.`);
}

function readyBranch({ folder }: Repository): string {
  const branch = run(folder, "git", "branch", "--show-current");
  if (!branch || branch === "main") throw new Problem("Stand on a branch: git switch -c <name>.");
  if (run(folder, "git", "status", "--porcelain")) throw new Problem("Something is not committed.");
  return branch;
}

/** A push starts its own test. When there is nothing new to push, one is asked for. */
async function push(repository: Repository, branch: string, words: Words): Promise<Sent> {
  const { folder, part } = repository;
  const pulls = `${repositoryPath(part)}/pulls`;
  const head = run(folder, "git", "rev-parse", "HEAD");
  const since = new Date(Math.floor(Date.now() / 1000) * 1000); // the host counts in whole seconds
  const open = await dock<Pull[]>("GET", `${pulls}?state=open&limit=50`);
  const before = open?.find((pull) => pull.head.ref === branch);
  run(folder, "git", "push", "--quiet", "--force-with-lease", "--set-upstream", "origin", branch);
  if (!before) {
    const body = { title: words.title, body: words.why, head: branch, base: "main" };
    const { number } = (await dock<Pull>("POST", pulls, body)) as Pull;
    return { number, head, since };
  }
  const { number } = before;
  await dock("PATCH", `${pulls}/${number}`, {
    title: words.title,
    ...(words.why && { body: words.why }),
  });
  if (before.head.sha === head) await test(part, before);
  return { number, head, since };
}

/** The version a commit on main was given, if it was given one. */
function versionAt({ folder }: Repository, commit: string): string | undefined {
  run(folder, "git", "fetch", "--quiet", "--tags", "origin");
  if (!attempt(folder, "git", "describe", "--exact-match", "--tags", commit).ok) return undefined;
  return (JSON.parse(run(folder, "git", "show", `${commit}:package.json`)) as Manifest).version;
}

async function isLanded(part: string, sent: Sent): Promise<boolean> {
  const pull = await pullOf(part, sent.number);
  if (pull.merged) return true;
  if (pull.state === "closed")
    throw new Problem(`Change ${sent.number} was closed without landing.`);
  const red = await readRed(part, sent);
  if (red) throw new Problem(`Change ${sent.number} is red:\n${red}`);
  return false;
}

async function isPublished(part: string, version: string, sent: Sent): Promise<boolean> {
  if ((await publishedVersions(part)).includes(version)) return true;
  const red = await readRed(part, sent);
  if (red)
    throw new Problem(`Landed, but ${version} is not published. Start its red run again.\n${red}`);
  return false;
}
