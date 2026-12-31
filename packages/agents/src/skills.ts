import { readdir, readFile, realpath } from "node:fs/promises";
import { join, resolve, sep } from "node:path";
import { SawhorseError, tool, type Action } from "@sdk-e/sawhorse-core";
import { z } from "zod";

const WHAT =
  "How special work is done here. When one of these fits, read it before you begin, and do as it says. `file` is another file of it, when it speaks of one.";

/** How special work is done, read when it is needed: a folder for each, with a `SKILL.md`. */
export function skills({ name, folder }: { name: string; folder: string }): Action {
  const place = () => resolve(made.home ?? "", folder);
  // `home`: the project it belongs to. Whoever puts projects together says where that is.
  const made: Action & { home?: string } = tool({
    name,
    description: WHAT,
    effect: "read",
    inputSchema: z.object({ skill: z.string(), file: z.string().optional() }),
    async execute({ skill, file = "SKILL.md" }) {
      const missing = new SawhorseError("not_found", `${skill} has no ${file}.`);
      if (!(await readdir(place())).includes(skill)) throw missing;
      const home = await realpath(join(place(), skill));
      const path = await realpath(join(home, file)).catch(() => "");
      // The model names the file: never one that stands elsewhere.
      if (!path.startsWith(home + sep)) throw missing;
      return readFile(path, "utf8");
    },
  });
  // They count as the project's own words, as `instructions` do. Before each thought, so a change counts at once.
  return Object.assign(made, {
    folder, // goes along when a project is built
    async load() {
      const { parse } = await import("yaml");
      const lines = (await readdir(place())).toSorted().map(async (skill) => {
        const text = await readFile(join(place(), skill, "SKILL.md"), "utf8").catch(() => "");
        const above = /^---\r?\n(.*?)\r?\n---/s.exec(text)?.[1];
        return above
          ? [`- ${skill}: ${(parse(above) as { description: string }).description}`]
          : [];
      });
      made.description = [WHAT, ...(await Promise.all(lines)).flat()].join("\n");
    },
  });
}
