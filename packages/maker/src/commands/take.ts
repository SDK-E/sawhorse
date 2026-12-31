import { publishedVersions } from "../dock.ts";
import { isOurs, packageName, partOf } from "../identity.ts";
import type { Repository } from "../repository.ts";
import { keptAlike } from "../rules/kept-alike.ts";
import { Problem, run } from "../shell.ts";
import { writeFiles } from "../skeleton.ts";

/**
 * Takes the newest version of the named parts, or of all those taken already. A part leans on
 * another as on a neighbour (peer), so whoever uses both holds one copy of it.
 */
export async function take(repository: Repository, parts: string[]): Promise<void> {
  const { manifest } = repository;
  const taken = Object.keys(manifest.devDependencies ?? {})
    .filter(isOurs)
    .map(partOf);
  const wanted = parts.length > 0 ? parts : taken;
  const newest = await Promise.all(
    wanted.map(async (part) => [part, (await publishedVersions(part))[0]] as const),
  );
  for (const [part, version] of newest) {
    if (!version) throw new Problem(`${part} was never published.`);
    manifest.devDependencies = { ...manifest.devDependencies, [packageName(part)]: version };
    if (part !== "maker") {
      manifest.peerDependencies = {
        ...manifest.peerDependencies,
        [packageName(part)]: `>=${version}`,
      };
    }
  }
  repository.manifest = manifest;
  run(repository.folder, "pnpm", "install", "--no-frozen-lockfile", "--ignore-scripts");
  if (wanted.includes("maker")) run(repository.folder, "pnpm", "maker", "alike");
  console.log(
    `Took ${newest.map(([part, version]) => `${part} ${version}`).join(", ") || "nothing"}.`,
  );
}

/** Writes again the files that every repository has in common. */
export function alike(repository: Repository): void {
  writeFiles(repository.folder, keptAlike(repository));
}
