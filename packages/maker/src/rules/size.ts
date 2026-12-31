import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { hasHome } from "../identity.ts";
import type { Rule } from "./index.ts";

const linesOf = (text: string): number =>
  text.split("\n").filter((line) => line.trim() !== "" && !/^\s*(\/\/|\/\*|\*)/.test(line)).length;

/** In the public copy the names are longer, so a line here and there takes two. */
const ROOM = hasHome ? 1 : 1.01;

/** A part that says how large it may become is held to it. It is raised by who owns the shape, in a change of its own. */
export const size: Rule = {
  name: "size",
  askedBy: "FRAMEWORK 9 (fewer lines in the framework: the build is red above the limit)",
  find({ folder, manifest }) {
    if (manifest.maker?.lines === undefined) return [];
    const most = Math.floor(manifest.maker.lines * ROOM);
    const lines = globSync("src/**/*.{ts,tsx}", { cwd: folder })
      .map((file) => linesOf(readFileSync(join(folder, file), "utf8")))
      .reduce((sum, one) => sum + one, 0);
    return lines > most
      ? [`src has ${lines} lines of code, ${most} at most. Take something out, or use a library.`]
      : [];
  },
};
