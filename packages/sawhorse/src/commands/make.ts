import { existsSync, globSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, extname, join } from "node:path";
import { SawhorseError } from "@sdk-e/sawhorse-core";
import { meant } from "@sdk-e/sawhorse-core/http";
import { dim, YES } from "../terminal.ts";
import { copyPart } from "./copy-part.ts";

const camel = (name: string): string =>
  name.replace(/-(\w)/g, (_, letter: string) => letter.toUpperCase());
const pascal = (name: string): string => camel(`-${name}`);

const FROM = join(import.meta.dirname, "../../skeletons/make");

/** `make list` writes three files, by folder. Every other kind is one file. */
const LIST = { models: "model.ts", actions: "list/actions.ts", pages: "list/pages.tsx" };

const wrong = (says: string) => new SawhorseError("invalid_input", says);
function ensureKnown(kind: string, name: string): void {
  const kinds = [...readdirSync(FROM).map((file) => file.replace(/\.tsx?$/, "")), "part"];
  if (!kinds.includes(kind))
    throw wrong(`There is no "${kind}".${meant(kind, kinds)} Choose: ${kinds.join(", ")}.`);
  if (!/^[a-z][a-z\d]*(-[a-z\d]+)*$/.test(name))
    throw wrong(`Write the name in small letters with hyphens: book-repair, not ${name}.`);
}

/** Writes the smallest file of this kind that works. */
export async function make(root: string, kind: string, name: string): Promise<number> {
  if (kind === "part") return copyPart(root, name);
  ensureKnown(kind, name);
  const one = { [`${kind}s`]: `${kind}.${kind === "page" ? "tsx" : "ts"}` };
  const files = Object.entries(kind === "list" ? LIST : one).map(([folder, from]) => ({
    from: join(FROM, from),
    file: `src/${folder}/${name}${extname(from)}`,
  }));
  const there = files.find(({ file }) => existsSync(join(root, file)));
  if (there) throw new SawhorseError("conflict", `${there.file} is there already.`);
  const model = globSync("*.ts", { cwd: join(root, "src/models") })[0]?.slice(0, -3);
  if (kind === "listener" && !model)
    throw new SawhorseError("not_found", "Make a model first: sawhorse make model repair.");
  for (const { from, file } of files) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), inWords(readFileSync(from, "utf8"), name, model));
    console.log(`  ${YES} ${file}${dim(NEXT[kind] ?? "")}`);
  }
  if (kind === "list") console.log(dim(`  The page is /${name}. What is kept, says the model.`));
  return 0;
}
const NEXT: Record<string, string> = { tool: "  Give it to an agent: tools: { … }" };

function inWords(text: string, name: string, model = ""): string {
  const words = { "my-thing": name, "my-model": model };
  for (const [mine, theirs] of Object.entries(words))
    for (const how of [String, camel, pascal]) text = text.replaceAll(how(mine), how(theirs));
  return text.replaceAll("MY_THING", name.toUpperCase().replaceAll("-", "_"));
}
