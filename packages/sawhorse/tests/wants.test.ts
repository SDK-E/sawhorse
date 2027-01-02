import { createHash, createHmac } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import * as helpers from "@sdk-e/sawhorse-helpers";
import { expect, test, vi } from "vitest";
import { docs } from "../src/commands/docs.ts";
import { findHelpers, type Helpers } from "../src/commands/find-helper.ts";

const GROUPS = JSON.parse(readFileSync("docs/helpers.json", "utf8")) as Helpers[];
const all = GROUPS.flatMap(({ from, helpers: own }) => own.map((one) => ({ ...one, from })));

/** Of the helpers themselves: what their package says of them. */
const SAID = readFileSync("node_modules/@sdk-e/sawhorse-helpers/HELPERS.md", "utf8");
test("each says what it does, and its examples are those of its package", () => {
  expect(all.filter(({ says }) => !says).map(({ name }) => name)).toEqual([]);
  expect(all.flatMap(({ gives = [] }) => gives).filter((one) => !SAID.includes(one))).toEqual([]);
});

/** What the examples speak of. */
const GIVEN = `
const people = [{ id: "a", name: "Ada", team: "Red", born: 1815 }, { id: "b", name: "Bo", team: "Blue", born: 1990 }, { id: "c", name: "Cy", team: "Red", born: 1950 }];
const ada = people[0], tags = ["tea", "milk", "tea", "jam"], chosen = ["tea"], names = ["Ada", "", undefined], folders = [{ id: "1" }, { id: "2", parent: "1" }];
const rates = { EUR: 1, USD: 1.085 }, lines = [{ price: 2.5 }, { price: 4 }], percent = 120, old = 80, seats = 2;
const before = { a: 1, b: 2 }, next = { a: 1, b: 3 }, defaults = { size: 1, colors: { ink: "red", back: "white" } }, own = { colors: { ink: "blue" } };
const time = "2026-12-31T09:30:00.000Z", day = "2026-12-31", holidays = ["2026-12-25"], cities = ["Lyon", "Vienna", "Annecy"], typed = "vi";
const shop = { week: { 4: ["09:00-18:00"] }, zone: "Europe/Paris" }, one = { from: "2026-12-31T09:00:00Z", to: "2026-12-31T10:00:00Z" }, other = { from: "2026-12-31T09:30:00Z", to: "2026-12-31T11:00:00Z" }, bookings = [one], busy = [one, other];
const text = "A long walk by the sea", title = "A long walk", html = "<p>Tea</p>", iban = "FR76 3000 6000 0112 3456 7890 189", taken = ["Plan"], name = "Ada King", secret = "a long secret of yours";
const work = async (one) => one, save = () => {};
`;
const names = Object.keys(helpers);
const run = async (code: string) => {
  const body = `${GIVEN}; return (async () => (${code.replace(/ \/\/ .*$/, "")}))()`;
  const made = new Function(...names, "createHash", "createHmac", body);
  const value: unknown = await made(...Object.values(helpers), createHash, createHmac);
  return typeof value === "string" ? value.replace(/[\u2009\u202f\u00a0]/g, " ") : value;
};
/** They need a browser, or the network. */
const ELSEWHERE = ["downloadText, downloadFile", "resizeImage", "averageColor", "fetchJson"];
const here = all.filter(
  ({ from, name }) => /helpers|^JavaScript/.test(from) && !ELSEWHERE.includes(name),
);
test.each(here)("$after works", async ({ after }) => {
  await run(after);
});

/** What is written by hand gives something else there: it is wrong, chance, or as good in another way. */
const OTHERWISE =
  /^(?:sum|round|splitAmount|addMonths|formatDateRange|mask|lighten, darken|mixColors|colorFor|safeFileName|randomCode|randomKey|shuffle|sign, verify|toMarkdownTable|now|timeAgo)$/;
/** Shown in part only, or with something from elsewhere. */
const isWhole = ({ before }: { before: string }) =>
  !/…|^(?:for|while|let|const|clearTimeout)\b|JSZip|levenshtein|hours\[|\* red|\(light|cache\./.test(
    before,
  );
test.each(here.filter((one) => isWhole(one) && !OTHERWISE.test(one.name)))(
  "$before gives the same as $after",
  async ({ before, after }) => {
    const [byHand, withIt] = [await run(before), await run(after)];
    if (typeof withIt !== "function") expect(withIt).toEqual(byHand);
  },
);

test("every helper stands in the list", () => {
  const told = new Set(all.flatMap(({ name }) => name.split(", ")));
  expect(names.filter((name) => name !== "setReader" && !told.has(name))).toEqual([]);
});

test.each([
  ["dedupe array", "unique"],
  ["sort by date newest first", "sortBy"],
  ["total of a cart", "sumBy"],
  ["next month", "addMonths"],
  ["date in German", "formatDate"],
  ["3 hours ago", "timeAgo"],
  ["valid email", "isEmail, normalizeEmail"],
  ["uuid", "randomKey"],
  ["copy to clipboard", "useCopy"],
  ["group by", "Object.groupBy"],
  ["business days", "addWorkingDays"],
  ["only the owner may edit", "ensureAllowed"],
  ["fuzzy search", "bestMatch"],
  ["wizard", "useSteps"],
  ["truncate", "truncate"],
  ["remove dublicates", "unique"],
  ["tomorow", "addDays"],
  ["sort by price", "sortBy"],
  ["send an email", "notify"],
  ["split bill between people", "splitAmount"],
  ["dedupe array of objects", "uniqueBy"],
  ["group orders by month", "useGroups"],
  ["remove duplicates from list", "unique"],
])("%s leads to %s", (asked, name) => {
  expect(findHelpers(all, asked)[0]?.name).toBe(name);
});

test.each([
  ["remove duplicates", "Remove duplicates from a list: unique (sawhorse/helpers)"],
  ["background job", "(files.md)"],
])("the command answers %s with what fits best first", async (asked, first) => {
  const said = vi.spyOn(console, "log").mockImplementation(() => {});
  await docs(asked.split(" "));
  const [[text]] = said.mock.calls as [[string]];
  said.mockRestore();
  expect(text.slice(0, first.length)).toBe(first);
});

test("pages of add-ons are found too: how to get one, and all of it once it is there", async () => {
  const said = vi.spyOn(console, "log").mockImplementation(() => {});
  const root = mkdtempSync(join(tmpdir(), "docs-"));
  const add = (file: string, text: string) => {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), text);
  };
  await docs(["money"], root);
  expect(said.mock.lastCall![0]).toContain("pnpm add @sdk-e/sawhorse-money");
  add("package.json", '{ "dependencies": { "@sdk-e/sawhorse-money": "1", "plain": "1" } }');
  add("node_modules/@sdk-e/sawhorse-money/package.json", '{ "keywords": ["sawhorse-add-on"] }');
  add("node_modules/@sdk-e/sawhorse-money/docs/money.md", "# Money\n\nAll of it.\n");
  add("node_modules/plain/package.json", "{}");
  add("node_modules/plain/docs/plain.md", "# Plain\n");
  await docs(["money"], root);
  expect(said.mock.lastCall![0]).toContain("All of it.");
  expect(await docs(["plain"], root)).toBeDefined();
  expect(said.mock.lastCall![0]).not.toContain("# Plain");
  said.mockRestore();
  rmSync(root, { recursive: true });
});
