import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { identity, makerFolder, registryUrl } from "./identity.ts";

export interface Values {
  part: string;
  floor: number;
  says: string;
  /** The version of Maker it is tested with. */
  maker: string;
}

/**
 * The files of a skeleton with its blanks filled in, by path. A name that begins with an underscore
 * stands for one with a dot: a package may not carry a .gitignore or a .npmrc of its own.
 */
export function skeleton(kind: string, values: Values): Map<string, string> {
  const folder = join(makerFolder, "skeletons", kind);
  const blanks: Record<string, string | boolean> = {
    ...identity,
    registryUrl,
    part: values.part,
    floor: String(values.floor),
    says: values.says,
    maker: values.maker,
  };
  const fill = (text: string) =>
    text.replace(/\[\[(\w+)\]\]/g, (blank, name: string) => String(blanks[name] ?? blank));
  return new Map(
    readdirSync(folder, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name))
      .map((file) => [placeOf(file.slice(folder.length + 1)), fill(readFileSync(file, "utf8"))]),
  );
}

const placeOf = (file: string): string => file.replace(/(^|\/)_/g, "$1.");

export function writeFiles(folder: string, files: Map<string, string>): void {
  for (const [file, text] of files) {
    mkdirSync(dirname(join(folder, file)), { recursive: true });
    writeFileSync(join(folder, file), text);
  }
}
