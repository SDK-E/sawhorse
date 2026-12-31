import { writeFileSync } from "node:fs";
import { expect, test } from "vitest";
import * as door from "../src/index.ts";

const FILE = new URL("../browser.js", import.meta.url);
/** What a page may know of a model: what it is called and what it holds, never its code. */
const shown = Object.fromEntries(
  Object.entries(door).flatMap(([exported, made]) => {
    if (typeof made !== "object" || made.kind !== "model") return [];
    const { kind, name, title, description, fields } = made;
    return [[exported, JSON.parse(JSON.stringify({ kind, name, title, description, fields }))]];
  }),
);

/** After a change of a model: `WRITE=1 pnpm vitest run tests/browser.test.ts`, then `pnpm maker check --repair`. */
test("what pages get of the models is what the models are", async () => {
  if (process.env["WRITE"])
    writeFileSync(
      FILE,
      `// What a page gets instead of this package. Written by tests/browser.test.ts.\n${Object.entries(
        shown,
      )
        .map(([exported, one]) => `export const ${exported} = ${JSON.stringify(one)};`)
        .join("\n")}\n`,
    );
  expect({ ...(await import(FILE.href)) }).toEqual(shown);
});
