import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Loaded } from "../load.ts";
import { CONFIG } from "../project.ts";

/** Runs before each test file: opens the project with the same modules that the tests import. */
export function settingUp(root: string, { things, config }: Loaded): string {
  const files = [...new Set(things.map(({ file }) => file))];
  const has = config.parts.map(({ dir }) => join(root, dir, CONFIG)).filter(existsSync);
  const list = files.map((file, i) => `${JSON.stringify(file)}: m${i}`);
  return [
    'import { afterAll } from "vitest";',
    'import { openTests } from "sawhorse/test-setup";',
    ...files.map((file, i) => `import * as m${i} from ${JSON.stringify(join(root, file))};`),
    ...has.map((file, i) => `import c${i} from ${JSON.stringify(file)};`),
    `afterAll(openTests({ name: ${JSON.stringify(config.name)}, parts: ${JSON.stringify(config.parts)},`,
    `  configs: [${has.map((_, i) => `c${i}`).join(", ")}], modules: { ${list.join(", ")} } }));\n`,
  ].join("\n");
}
