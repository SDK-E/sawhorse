import { dock, repositoryPath, type Pull } from "../dock.ts";
import type { Repository } from "../repository.ts";
import { attempt, run } from "../shell.ts";
import { nextVersion, readTitle, type Title } from "../versions.ts";
import { join, pullOf, type Joined } from "./join.ts";
import { publish } from "./publish.ts";

/**
 * Puts a tested change on main and publishes it. Main only takes it if nothing else landed since the
 * test: then git refuses, and the change is tested again. That refusal is the whole queue.
 */
export async function land(repository: Repository, number: string, tested: Joined): Promise<void> {
  const pull = await pullOf(repository.part, number);
  if (pull.merged) return publishLanded(repository, pull);
  if (pull.state === "closed") return console.log("Closed meanwhile. Nothing to land.");
  if (pull.draft) return console.log("A draft. It lands once it is marked ready.");
  if (pull.head.sha !== tested.head) return console.log("A newer push came. Its own run lands it.");

  const joined = join(repository, number);
  if (joined.base !== tested.base) return testAgain(repository, pull);
  const version = save(repository, pull);
  if (!push(repository, version)) return testAgain(repository, pull);
  await dock("POST", `${repositoryPath(repository.part)}/pulls/${number}/merge`, {
    Do: "manually-merged",
    MergeCommitID: run(repository.folder, "git", "rev-parse", "HEAD"),
  });
  await dock(
    "DELETE",
    `${repositoryPath(repository.part)}/branches/${encodeURIComponent(pull.head.ref)}`,
  );
  console.log(`Landed: ${pull.title}`);
  if (version) await publishBuilt(repository);
}

/** The first version of a repository, straight from its main. */
export async function landFirst(repository: Repository): Promise<void> {
  const version = lastVersion(repository) ? undefined : save(repository, undefined);
  if (version) push(repository, version);
  await publishBuilt(repository);
}

async function publishLanded(repository: Repository, pull: Pull): Promise<void> {
  run(
    repository.folder,
    "git",
    "checkout",
    "--quiet",
    "--force",
    "--detach",
    pull.merge_commit_sha as string,
  );
  if (attempt(repository.folder, "git", "describe", "--exact-match", "--tags").ok)
    await publishBuilt(repository);
}

async function publishBuilt(repository: Repository): Promise<void> {
  run(repository.folder, "pnpm", "install", "--frozen-lockfile", "--ignore-scripts");
  await publish(repository);
}

export async function test(part: string, pull: Pull): Promise<void> {
  await dock("POST", `${repositoryPath(part)}/actions/workflows/change.yml/dispatches`, {
    ref: "main",
    inputs: { pull: String(pull.number), head: pull.head.sha },
  });
}

async function testAgain(repository: Repository, pull: Pull): Promise<void> {
  await test(repository.part, pull);
  console.log("Main moved since the test. Testing again with the newest.");
}

function lastVersion({ folder }: Repository): string | undefined {
  const found = attempt(folder, "git", "describe", "--tags", "--abbrev=0", "--match", "v*");
  return found.ok ? found.output.slice(1) : undefined;
}

/** One commit, with the version and the line in the changelog when users would see a difference. */
function save(repository: Repository, pull: Pull | undefined): string | undefined {
  const { folder } = repository;
  const title = readTitle(pull?.title ?? "feat: first version");
  const version = nextVersion(lastVersion(repository), title);
  if (version) {
    repository.manifest = { ...repository.manifest, version };
    const { withdrawn, important } = repository.manifest;
    const changelog = withLine(repository.read("CHANGELOG.md"), version, title, pull);
    repository.write("CHANGELOG.md", withWarnings(withImportant(changelog, important), withdrawn));
    run(folder, "git", "add", "package.json", "CHANGELOG.md");
  }
  const [name, mail] = run(
    folder,
    "git",
    "log",
    "-1",
    "--format=%an%n%ae",
    pull ? "refs/maker/change" : "HEAD",
  ).split("\n");
  const message = pull ? `${title.text} (#${pull.number})` : title.text;
  run(
    folder,
    "git",
    "-c",
    `user.name=${name}`,
    "-c",
    `user.email=${mail}`,
    "commit",
    "--quiet",
    "--allow-empty",
    "--message",
    message,
  );
  if (version) run(folder, "git", "tag", `v${version}`);
  return version;
}

function withLine(
  changelog: string,
  version: string,
  title: Title,
  pull: Pull | undefined,
): string {
  const breaks = title.breaks ? "**Breaks the door.** " : "";
  const from = pull ? ` (#${pull.number})` : "";
  const entry = `## ${version}\n\n- ${breaks}${title.what}${from}\n`;
  const [head, ...rest] = changelog.split(/^(?=## )/m) as [string, ...string[]];
  return [`${head.trimEnd()}\n`, entry, ...rest.map((old) => `${old.trimEnd()}\n`)].join("\n");
}

/** Puts what `important` in package.json says of a version first in the list of that version. */
export function withImportant(
  changelog: string,
  important: Readonly<Record<string, string>> = {},
): string {
  let text = changelog;
  for (const [version, says] of Object.entries(important)) {
    const line = `- **Important.** ${says}\n`;
    if (!text.includes(line)) text = text.replace(`## ${version}\n\n`, (head) => `${head}${line}`);
  }
  return text;
}

/** Says under each version that `withdrawn` in package.json names that nobody should use it, and why. */
export function withWarnings(
  changelog: string,
  withdrawn: Readonly<Record<string, string>> = {},
): string {
  let text = changelog;
  for (const [version, why] of Object.entries(withdrawn)) {
    const warning = `**Don't use this version.** ${why}`;
    const head = `## ${version}\n\n`;
    if (!text.includes(head + warning)) text = text.replace(head, () => `${head}${warning}\n\n`);
  }
  return text;
}

function push({ folder }: Repository, version: string | undefined): boolean {
  const tag = version ? [`refs/tags/v${version}`] : [];
  const pushed = attempt(
    folder,
    "git",
    "push",
    "--atomic",
    "origin",
    "HEAD:refs/heads/main",
    ...tag,
  );
  if (
    !pushed.ok &&
    !/fetch first|non-fast-forward|already exists|cannot lock ref|stale info/.test(pushed.output)
  ) {
    throw new Error(pushed.output);
  }
  return pushed.ok;
}
