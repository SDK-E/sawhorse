import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { findHelpers, type Helpers } from "./find-helper.ts";

const FOLDER = join(import.meta.dirname, "../../docs");
/** All helpers as their package describes them, each with what it gives. */
const described = (): string => {
  const at = fileURLToPath(import.meta.resolve("@sdk-e/sawhorse-helpers/package.json"));
  return readFileSync(join(at, "../HELPERS.md"), "utf8").replace(/^#+ .*\n/gm, "");
};
const wants = () =>
  (JSON.parse(readFileSync(join(FOLDER, "helpers.json"), "utf8")) as Helpers[]).flatMap(
    ({ from, helpers }) => helpers.map((one) => ({ ...one, from })),
  );
/** All there is to want, a line each. */
const allWants = () =>
  wants()
    .map(({ want, after }) => `- ${want}: \`${after}\`\n`)
    .join("");
/** The helpers that fit best: what one wants, by hand and with it, and what its package says. */
function helpersFor(asked: string): string[] {
  const all = described().split(/(?<=\n {4}.*\n)/);
  return findHelpers(wants(), asked)
    .slice(0, 3)
    .map(({ want, name, before, after, from }) => {
      const says = name
        .split(", ")
        .flatMap((one) => all.find((it) => it.includes(`${one}(`)) ?? []);
      return `(${from})\n## ${want}: ${name}\n\nBy hand: ${before}\nWith it: ${after}\n\n${says.map((one) => one.trimStart()).join("")}`;
    });
}
/** Where a part begins. */
const PART = /^(?=#{1,2} )/m;

/** Prints a page of the documentation by its name, or the sections that say most about these words and the helpers that fit. */
export async function docs(asked: string[]): Promise<number> {
  const words = asked.flatMap((one) => one.toLowerCase().split(/[\s-]+/));
  const pages = readdirSync(FOLDER).filter((file) => file.endsWith(".md"));
  const read = (file: string) => readFileSync(join(FOLDER, file), "utf8");
  const [word] = asked;
  if (word === undefined) {
    for (const page of pages)
      console.log(`  ${page.slice(0, -3).padEnd(10)}${read(page).split("\n")[2]}`);
    return 0;
  }
  if (asked.length === 1 && pages.includes(`${word}.md`)) {
    console.log(read(`${word}.md`) + (word === "helpers" ? allWants() : ""));
    return 0;
  }
  const parts = pages.flatMap((page) =>
    read(page)
      .split(PART)
      .map((text) => ({ page, text })),
  );
  const points = ({ text }: { text: string }) => {
    const [title = "", ...rest] = text.toLowerCase().split("\n");
    const body = rest.join("\n");
    return words.reduce(
      (sum, one) =>
        sum +
        (title.startsWith(one) ? 10 : title.includes(one) ? 5 : 0) +
        Math.min(3, body.split(one).length - 1),
      0,
    );
  };
  const best = parts
    .filter((part) => points(part) > 0)
    .toSorted((a, b) => points(b) - points(a))
    .slice(0, 3)
    .map(({ page, text }) => `(${page})\n${text}`);
  const told = [...best, ...helpersFor(asked.join(" "))];
  console.log(told.join("\n") || "  Nothing is said about that. The pages: sawhorse docs");
  return told.length > 0 ? 0 : 1;
}
