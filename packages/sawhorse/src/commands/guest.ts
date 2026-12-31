import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** In the terminal one is a guest like any visitor without an account, and always the same one. Gives the secret of that guest. */
export function guestOf(root: string): string {
  const file = join(root, ".sawhorse/guest");
  if (!existsSync(file)) {
    mkdirSync(join(root, ".sawhorse"), { recursive: true });
    writeFileSync(file, randomUUID(), { mode: 0o600 });
  }
  return readFileSync(file, "utf8");
}
