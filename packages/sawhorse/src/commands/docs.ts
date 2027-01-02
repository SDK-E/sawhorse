import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { sortBy, sum, unique } from "@sdk-e/sawhorse-helpers";
import { findHelpers, type Helpers } from "./find-helper.ts";

const FOLDER = join(import.meta.dirname, "../../docs");
const wants = () =>
  (JSON.parse(readFileSync(join(FOLDER, "helpers.json"), "utf8")) as Helpers[]).flatMap(
    ({ from, helpers }) => helpers.map((one) => ({ ...one, from })),
  );
/** A helper as it is told: what one wants, by hand and with it, and what it gives. */
const told = ({
  want,
  name,
  from,
  before,
  after,
  says,
  gives = [],
}: ReturnType<typeof wants>[number]) =>
  `${want}: ${name} (${from})\n  By hand: ${before}\n  With it: ${after}\n  ${[says, ...gives].join("\n  ")}\n`;
/** Where a part begins. */
const PART = /^(?=#{1,2} )/m;

/** Prints a page of the documentation by its name, or the sections that say most about these words and the helpers that fit. */
export async function docs(asked: string[]): Promise<number> {
  const words = asked.flatMap((one) => one.toLowerCase().split(/[\s-]+/));
  const pages = readdirSync(FOLDER).filter((file) => file.endsWith(".md"));
  const read = (file: string) => readFileSync(join(FOLDER, file), "utf8");
  const [word] = asked;
  if (!word) {
    for (const page of pages)
      console.log(`  ${page.slice(0, -3).padEnd(20)}${/^[A-Z][^.]*/m.exec(read(page))?.[0]}`);
    return 0;
  }
  if (asked.length === 1 && pages.includes(`${word}.md`)) {
    console.log(read(`${word}.md`));
    if (word === "helpers")
      for (const { want, after } of wants()) console.log(`- ${want}: \`${after}\``);
    return 0;
  }
  const count = (page: string) => (text: string) => {
    const low = text.toLowerCase();
    const title = low.slice(0, low.indexOf("\n"));
    const each = words.map(
      (one) => (title.includes(one) ? 7 : 0) + Math.min(3, low.split(one).length - 1),
    );
    return {
      page,
      text,
      has: each.filter(Boolean).length,
      points: sum(each),
      inTitle: words.some((one) => title.includes(one)),
    };
  };
  const counted = pages.flatMap((page) => read(page).split(PART).map(count(page)));
  // All the words, or as many of them as any section has.
  const most = Math.max(1, ...counted.map(({ has }) => has));
  const best = sortBy(
    counted.filter(({ has }) => has === most),
    "-points",
  );
  const found = findHelpers(wants(), asked.join(" ")).slice(0, 3);
  const sure = found.filter(({ isSure }) => isSure);
  // What to write comes first and is short. Then only what has one of the words in its title.
  const shown =
    sure.length > 0 ? best.filter(({ inTitle }) => inTitle).slice(0, 1) : best.slice(0, 3);
  const others = unique(best.map(({ page }) => `sawhorse docs ${page.slice(0, -3)}`)).slice(0, 3);
  const all = [...sure.map(told), ...shown.map(({ page, text }) => `(${page})\n${text}`)];
  if (sure.length > 0) all.push(`More: ${others.join(", ")}`);
  console.log(all.join("\n") || "  Nothing is said about that. The pages: sawhorse docs");
  return all.length > 0 ? 0 : 1;
}
