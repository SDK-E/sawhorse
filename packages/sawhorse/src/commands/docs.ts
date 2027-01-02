import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { sortBy, sum, unique } from "@sdk-e/sawhorse-helpers";
import { findHelpers, type Helpers } from "./find-helper.ts";

const FOLDER = join(import.meta.dirname, "../../docs");
const wants = () =>
  (JSON.parse(readFileSync(join(FOLDER, "helpers.json"), "utf8")) as Helpers[]).flatMap(
    ({ from, helpers }) => helpers.map((one) => ({ ...one, from })),
  );
/** A helper as it is told: what one wants, by hand and with it, and what it gives. */
const told = (one: ReturnType<typeof wants>[number]) =>
  `${one.want}: ${one.name} (${one.from})\n  By hand: ${one.before}\n  With it: ${one.after}\n  ${[one.says, ...(one.gives ?? [])].join("\n  ")}\n`;
/** Where a part begins. */
const PART = /^(?=#{1,2} )/m;

const addOn = (name: string, says: string) =>
  [
    name,
    `# ${says}\n\nAn add-on: \`pnpm add @sdk-e/sawhorse-${name}\`. Then \`sawhorse docs ${name}\` says all of it.\n`,
  ] as const;
/** Add-ons that bring their page themselves: until they are there, this says so. */
const ELSEWHERE = [
  addOn("money", "Money: payments, checkout, subscriptions, invoices, refunds, payouts"),
  addOn("stripe", "Stripe: the payment company for real money"),
];
const pagesIn = (folder: string) =>
  (existsSync(folder) ? readdirSync(folder) : [])
    .filter((file) => file.endsWith(".md"))
    .map((file) => [file.slice(0, -3), readFileSync(join(folder, file), "utf8")] as const);

/** Our pages, and those of the packages that this project added. */
function allPages(root: string): Map<string, string> {
  const own = join(root, "package.json");
  const { dependencies = {} } = existsSync(own) ? JSON.parse(readFileSync(own, "utf8")) : {};
  const added = Object.keys(dependencies)
    .map((name) => join(root, "node_modules", name))
    .filter((folder) => {
      const about = join(folder, "package.json");
      return existsSync(about) && readFileSync(about, "utf8").includes('"sawhorse-add-on"');
    });
  return new Map([
    ...ELSEWHERE,
    ...added.flatMap((one) => pagesIn(join(one, "docs"))),
    ...pagesIn(FOLDER),
  ]);
}

const ABOUT = /^(?:[A-Z]|# .*:)[^.\n]*/m;
/** What each page is about, in a line. */
function printNames(pages: Map<string, string>): number {
  for (const [page, text] of sortBy([...pages], "0"))
    console.log(`  ${page.padEnd(20)}${ABOUT.exec(text)?.[0].replace(/^# .*?: /, "")}`);
  return 0;
}

/** Prints a page of the documentation by its name, or the sections that say most about these words and the helpers that fit. */
export async function docs(asked: string[], root = process.cwd()): Promise<number> {
  const words = asked.flatMap((one) => one.toLowerCase().split(/[\s-]+/));
  const pages = allPages(root);
  const [word] = asked;
  if (!word) return printNames(pages);
  const whole = asked.length === 1 && pages.get(word);
  if (whole) {
    console.log(whole);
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
  const counted = [...pages].flatMap(([page, text]) => text.split(PART).map(count(page)));
  // All the words, or as many of them as any section has.
  const most = Math.max(1, ...counted.map(({ has }) => has));
  const best = sortBy(
    counted.filter(({ has }) => has === most),
    "-points",
  );
  const sure = findHelpers(wants(), asked.join(" "))
    .slice(0, 3)
    .filter(({ isSure }) => isSure);
  // What to write comes first and is short. Then only what has one of the words in its title.
  const shown =
    sure.length > 0 ? best.filter(({ inTitle }) => inTitle).slice(0, 1) : best.slice(0, 3);
  const others = unique(best.map(({ page }) => `sawhorse docs ${page}`)).slice(0, 3);
  const all = [...sure.map(told), ...shown.map(({ page, text }) => `(${page}.md)\n${text}`)];
  if (sure.length > 0) all.push(`More: ${others.join(", ")}`);
  console.log(all.join("\n") || "  Nothing is said about that. The pages: sawhorse docs");
  return all.length > 0 ? 0 : 1;
}
