import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** All helpers, each with its example, as their package brings them. */
const allHelpers = (): string => {
  const at = fileURLToPath(import.meta.resolve("@sdk-e/sawhorse-helpers/package.json"));
  return readFileSync(join(at, "../HELPERS.md"), "utf8").replace(/^# .*\n/, "");
};
const FOLDER = join(import.meta.dirname, "../../docs");
const HELPERS = "helpers.md";
/** Where a part begins: at a title, and among the helpers at each of them. */
const PART = /^(?=#{1,2} )/m;
const EACH = /(?<=\n {4}.*\n)/;

/** Prints a page of the documentation by its name, or the three sections that say most about these words. */
export async function docs(asked: string[]): Promise<number> {
  const words = asked.flatMap((one) => one.toLowerCase().split(/[\s-]+/));
  const pages = readdirSync(FOLDER).filter((file) => file.endsWith(".md"));
  const read = (file: string) =>
    readFileSync(join(FOLDER, file), "utf8") + (file === HELPERS ? allHelpers() : "");
  const [word] = asked;
  if (word === undefined) {
    for (const page of pages)
      console.log(`  ${page.slice(0, -3).padEnd(10)}${read(page).split("\n")[2]}`);
    return 0;
  }
  if (asked.length === 1 && pages.includes(`${word}.md`)) {
    console.log(read(`${word}.md`));
    return 0;
  }
  const parts = pages.flatMap((page) =>
    read(page)
      .split(PART)
      .flatMap((part) => (page === HELPERS && /\n {4}/.test(part) ? part.split(EACH) : [part]))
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
    .slice(0, 3);
  console.log(
    best.map(({ page, text }) => `(${page})\n${text}`).join("\n") ||
      "  Nothing is said about that. The pages: sawhorse docs",
  );
  return best.length > 0 ? 0 : 1;
}
