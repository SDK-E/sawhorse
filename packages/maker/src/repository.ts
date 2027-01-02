import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { partOf } from "./identity.ts";
import { Problem } from "./shell.ts";

export interface Manifest {
  name: string;
  version: string;
  description: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  /** Versions nobody should use, each with why in a sentence. The changelog and the releases say so. */
  withdrawn?: Record<string, string>;
  /** What people have to know or do about a version, in a sentence or two. It stands first in its list. */
  important?: Record<string, string>;
  /** `private`: folders that stay at home, out of the public copy. `list`: where a part with very many names describes them itself. */
  maker?: { floor: number; lines?: number; private?: string[]; list?: string };
  [other: string]: unknown;
}

/** A repository of the framework, as it lies in a folder. */
export class Repository {
  readonly folder: string;

  constructor(folder: string) {
    if (!existsSync(join(folder, "package.json"))) {
      throw new Problem(`No package.json in ${folder}. Run maker at the top of a repository.`);
    }
    this.folder = folder;
  }

  has(file: string): boolean {
    return existsSync(join(this.folder, file));
  }

  read(file: string): string {
    return readFileSync(join(this.folder, file), "utf8");
  }

  write(file: string, text: string): void {
    writeFileSync(join(this.folder, file), text);
  }

  get manifest(): Manifest {
    return JSON.parse(this.read("package.json")) as Manifest;
  }

  set manifest(manifest: Manifest) {
    this.write("package.json", `${JSON.stringify(manifest, null, 2)}\n`);
  }

  /** "core" for a package called "@scope/core". */
  get part(): string {
    return partOf(this.manifest.name);
  }

  get floor(): number {
    return this.manifest.maker?.floor ?? 0;
  }
}
