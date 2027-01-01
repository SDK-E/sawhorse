import { dirname, join } from "node:path";
import type { Repository } from "./repository.ts";

export const DOOR = "src/index.ts";
const LINE =
  /^export (?:type )?\{ (?<names>[\w$, ]+) \} from "(?<from>\.\/[\w./-]+)"; \/\/ (?:asked by: \S.*|for: (?<kinds>\S.*))$/;

/** One line of a door: the names it lets out, and the file they come from. */
export interface DoorLine {
  number: number;
  text: string;
  /** Nothing when the line is not written the way a door is. */
  names: string[];
  file: string;
  /** The kinds of project that need it. Nothing on a line of the older form, "asked by". */
  kinds?: string | undefined;
}

/** The lines of the door that say something. */
export function readDoor(repository: Repository): DoorLine[] {
  if (!repository.has(DOOR)) return [];
  return repository
    .read(DOOR)
    .split("\n")
    .map((text, index) => ({ text: text.trim(), number: index + 1 }))
    .filter(({ text }) => text !== "" && !text.startsWith("//"))
    .map((line) => {
      const { names = "", from = "", kinds } = LINE.exec(line.text)?.groups ?? {};
      return { ...line, names: namesIn(names), file: join(dirname(DOOR), from), kinds };
    });
}

/** "type Unit, parse as read" lets out Unit and read. */
const namesIn = (list: string): string[] =>
  list
    .split(",")
    .map((name) => name.trim().split(/\s+/).at(-1) as string)
    .filter(Boolean);

/**
 * What a name is for, from the comment right above it: `format(q: Quantity): string`: "As text."
 * Nothing when there is no comment.
 */
export function describe(repository: Repository, file: string, name: string): string | undefined {
  if (!repository.has(file)) return undefined;
  const source = repository.read(file);
  const called = name.replace("$", "\\$");
  const declared = new RegExp(
    // The last form is a name of a library that goes through as it is: export { z } from "zod".
    String.raw`\*/\s*export (?:(?:async )?(?<kind>function|const|class|interface|type) ${called}\b(?<rest>[^{;=]*)|\{ ${called} \} from)`,
  ).exec(source);
  if (!declared?.groups) return undefined;
  const comment = source.slice(source.lastIndexOf("/**", declared.index) + 3, declared.index);
  const says = comment.replace(/^\s*\* ?/gm, "").split(/\n\s*\n|\n@/)[0] ?? "";
  const shape = declared.groups["kind"] === "function" ? declared.groups["rest"] : "";
  return `\`${name}${squeeze(shape ?? "")}\`: ${squeeze(says)}`;
}

const squeeze = (text: string): string => text.replace(/\s+/g, " ").trim();

/**
 * The guide as users of the part get it: what its builders wrote, then the list of the door. The
 * list is made here and kept nowhere, so two changes never meet in it. A part with very many names
 * keeps a list of its own (`maker.list` in package.json): the guide then points to it.
 */
export function fullGuide(repository: Repository): string {
  const own = repository.manifest.maker?.list;
  if (own)
    return `${repository.read("GUIDE.md").trimEnd()}\n\nEverything it offers, with examples: ${own}\n`;
  const list = readDoor(repository).flatMap(({ names, file }) =>
    names.map((name) => `- ${describe(repository, file, name) ?? `\`${name}\``}`),
  );
  const guide = repository.read("GUIDE.md").trimEnd();
  return list.length > 0 ? `${guide}\n\n## What it offers\n\n${list.join("\n")}\n` : `${guide}\n`;
}
