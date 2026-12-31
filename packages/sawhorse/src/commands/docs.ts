import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const FOLDER = join(import.meta.dirname, "../../docs");

/** Prints a page of the documentation by its name, or the three sections that say most about these words. */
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
    console.log(read(`${word}.md`));
    return 0;
  }
  const parts = pages.flatMap((page) =>
    read(page)
      .split(/^(?=#{1,2} )/m)
      .map((text) => ({ page, text })),
  );
  const points = ({ text }: { text: string }) => {
    const [title = "", ...rest] = text.toLowerCase().split("\n");
    const body = rest.join("\n");
    return words.reduce(
      (sum, one) => sum + (title.includes(one) ? 5 : 0) + Math.min(3, body.split(one).length - 1),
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
