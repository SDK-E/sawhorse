import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

/** The program of a package Maker brings, so that every repository is tested with the same one. */
export function program(packageName: string, name = packageName): string {
  const from = createRequire(import.meta.url);
  let folder = dirname(from.resolve(packageName));
  while (!existsSync(join(folder, "package.json"))) folder = dirname(folder);
  const { bin } = from(join(folder, "package.json")) as { bin: string | Record<string, string> };
  return join(folder, typeof bin === "string" ? bin : (bin[name] as string));
}
