import { packageName } from "../identity.ts";
import type { Rule } from "./index.ts";

export const oneCopy: Rule = {
  name: "one copy",
  askedBy: "architecture 3.4 (an app holds one copy of each part)",
  find(repository) {
    if (!repository.has("pnpm-lock.yaml")) return ["pnpm-lock.yaml is missing. Run pnpm install."];
    const held = new Map<string, Set<string>>();
    const entry = new RegExp(`^ {2}'?${packageName("")}([\\w-]+)@([^:('\\s]+)`, "gm");
    for (const [, part, version] of repository.read("pnpm-lock.yaml").matchAll(entry)) {
      held.set(part as string, (held.get(part as string) ?? new Set()).add(version as string));
    }
    return [...held]
      .filter(([, versions]) => versions.size > 1)
      .map(
        ([part, versions]) => `${part} is here in ${[...versions].join(" and ")}. Run maker take.`,
      );
  },
};
