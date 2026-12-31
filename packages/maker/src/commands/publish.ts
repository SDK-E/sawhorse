import { cpSync, rmSync } from "node:fs";
import { join } from "node:path";
import { publishedVersions } from "../dock.ts";
import { fullGuide } from "../door.ts";
import { program } from "../program.ts";
import { Repository, type Manifest } from "../repository.ts";
import { run } from "../shell.ts";

/** Builds the version that lies here and gives it to the registry. A second time does nothing. */
export async function publish(repository: Repository): Promise<void> {
  const { folder, part, manifest } = repository;
  if ((await publishedVersions(part)).includes(manifest.version)) {
    console.log(`${part} ${manifest.version} is in the registry already.`);
    return;
  }
  build(repository);
  repository.write("GUIDE.md", fullGuide(repository));
  run(folder, "pnpm", "publish", "--no-git-checks", "--ignore-scripts");
  if (repository.has("create/package.json")) {
    cpSync(join(folder, ".npmrc"), join(folder, "create/.npmrc"));
    publishCreate(new Repository(join(folder, "create")), manifest);
  }
  console.log(`Published ${part} ${manifest.version}.`);
}

/** `pnpm create @scope` asks for a package called create. It only starts this version, so it bears the same number. */
function publishCreate(create: Repository, { name, version }: Manifest): void {
  create.manifest = { ...create.manifest, version, dependencies: { [name]: version } };
  run(
    create.folder,
    "pnpm",
    "publish",
    "--no-git-checks",
    "--ignore-scripts",
    "--ignore-workspace",
  );
}

export function build({ folder }: Repository): void {
  rmSync(join(folder, "dist"), { recursive: true, force: true });
  run(
    folder,
    process.execPath,
    program("typescript/package.json", "tsc"),
    "--project",
    "tsconfig.build.json",
  );
}
