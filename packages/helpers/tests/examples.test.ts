import { readFileSync, writeFileSync } from "node:fs";
import { expect, test } from "vitest";
import * as helpers from "../src/index.ts";

/** All helpers as they describe themselves: what they do, and what they give. */
const SOURCES = [
  "lists",
  "numbers",
  "money",
  "units",
  "dates",
  "calendar",
  "repeats",
  "repeat-text",
  "opening",
  "format",
  "words",
  "texts",
  "colors",
  "files",
  "contact",
  "prompts",
  "keys",
  "requests",
  "react",
  "react-forms",
  "react-page",
];
const DOC = /\/\*\*\n((?: \*[^\n]*\n)+?) \*\/\nexport (?:async )?(?:const|function) (\w+)/g;
const isExample = (line: string) => line.startsWith("@example ");
/** A few spaces that Intl writes are narrow ones. */
const plain = (value: unknown) =>
  typeof value === "string" ? value.replace(/[\u2009\u202f\u00a0]/g, " ") : value;
const all = SOURCES.flatMap((file) =>
  [...readFileSync(`src/${file}.ts`, "utf8").matchAll(DOC)].map(([, doc = "", name = ""]) => {
    const lines = doc.split("\n").map((line) => line.replace(/^ \* ?/, ""));
    return {
      file,
      name,
      says: lines.filter((line) => line && !isExample(line)).join(" "),
      examples: lines.filter(isExample).map((line) => line.slice(9)),
    };
  }),
);

const tried = all
  .filter(({ file }) => !file.startsWith("react"))
  .flatMap(({ examples }) => examples)
  .filter((one) => one.includes(" // "))
  .map((one) => {
    const at = one.lastIndexOf(" // ");
    return [one.slice(0, at), one.slice(at + 4)] as const;
  });

test.each(tried)("%s is %s", async (code, result) => {
  const names = Object.keys(helpers);
  const run = (text: string) =>
    new Function(...names, `return (async () => (${text}))()`)(...Object.values(helpers));
  const given = code.replace(/\((\w+): string\)/g, "($1)");
  expect(plain(await run(given))).toEqual(await run(result));
});

test("each has a sentence and an example, and they make the list", () => {
  const doors = Object.keys(helpers).filter((name) => name !== "setReader");
  const known = new Set(all.map(({ name }) => name));
  expect(doors.filter((name) => !known.has(name))).toEqual([]);
  for (const { name, examples } of all) expect([name, examples.length > 0]).toEqual([name, true]);
  const list = SOURCES.map((file) => {
    const lines = all
      .filter((one) => one.file === file)
      .map(({ says, examples }) => `${examples.join("\n")}\n    ${says}`);
    return `## ${file}\n\n${lines.join("\n")}`;
  }).join("\n\n");
  writeFileSync("HELPERS.md", `# All helpers\n\n${list}\n`);
  // The guide names some of each kind, and only ones that are there.
  const guide = readFileSync("GUIDE.md", "utf8").split("HELPERS.md").at(-1)!;
  const named = [...guide.matchAll(/`([a-zA-Z0-9]+)`/g)].map(([, name = ""]) => name);
  expect(named.filter((name) => !all.some((one) => one.name === name))).toEqual([]);
});
