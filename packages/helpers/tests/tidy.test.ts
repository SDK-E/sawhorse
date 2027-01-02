import { expect, test } from "vitest";
import { parseSync } from "rolldown/utils";
import * as helpers from "../src/index.ts";
import { createLook, written, type Code } from "../src/tidy/index.ts";

/** Code that people write by hand, and what a helper makes of it. */
const look = createLook((file, text) => {
  const { program, comments, errors } = parseSync(file, text, { preserveParens: false });
  return errors.length > 0
    ? undefined
    : ({ text, body: program.body, comments } as unknown as Code);
}, Object.keys(helpers));
const done = (text: string, only?: string) => {
  let now = text;
  for (let next = look("a.tsx", now, only).changes; next.length > 0;) {
    now = written(now, next);
    next = look("a.tsx", now, only).changes;
  }
  return now;
};
const seen = (text: string) =>
  look("a.tsx", text).places.map(({ name, exact }) => `${name}${exact ? "!" : ""}`);

test.each([
  ["const a = [...new Set(b.filter(Boolean))];", "const a = unique(compact(b));"],
  ["const a = b.values().filter(Boolean);", "const a = b.values().filter(Boolean);"],
  ["const a = b?.c.map(d).filter(Boolean);", undefined],
  ["await new Promise((go) => setTimeout(go, 20));", "await sleep(20);"],
  [
    'const a = await bed.list({ where: { owner: who }, order: "sun", limit: Infinity });',
    'const a = await bed.all({ owner: who }, { order: "sun" });',
  ],
  ["const a = await bed.list({ limit: Infinity });", "const a = await bed.all();"],
  ["const a = await bed.list({ limit: Infinity, skip: 3 });", undefined],
  [
    'const [a] = await bed.list({ where: { name: "N" }, limit: 1 });',
    'const a = await bed.first({ name: "N" });',
  ],
  [
    'const a = (await bed.list({ where: { name: "N" }, limit: 1 }))[0]?.sun;',
    'const a = (await bed.first({ name: "N" }))?.sun;',
  ],
  // A condition that may have no value: first() would refuse what list() passed over.
  ["const [a] = await bed.list({ where: { name }, limit: 1 });", undefined],
  // And one with a name of its own says nothing about what is in it.
  ["const [a] = await bed.list({ where: said, limit: 1 });", undefined],
  ["const [a] = await bed.list({ limit: 1 });", "const a = await bed.first();"],
  ["/** 🌱 */ const a = new Date().toISOString();", "/** 🌱 */ const a = now();"],
  ["const a = new Date().toISOString().slice(0, 10);", 'const a = today("UTC");'],
  ["const a = [...new Set(/* in any order */ b)];", undefined],
])("%s", (before, after) => {
  const inUse = `import { range } from "sawhorse/helpers";\n${before}`;
  expect(done(inUse).replace(/^import .*\n/gm, "")).toBe(after ?? before);
});

test("a short line stays when a helper would only bring an import", () => {
  const short = "const a = [...new Set(b)].filter(Boolean);\nconst c = new Date().toISOString();\n";
  expect(done(short)).toBe(short);
  expect(seen(short)).toEqual([]);
  expect(done(short, "unique")).toContain("unique(b).filter(Boolean)");
  // Another helper brings the import, so the others cost nothing any more.
  expect(done(`${short}await new Promise((go) => setTimeout(go, 20));\n`)).toContain(
    "const a = compact(unique(b));\nconst c = now();\nawait sleep(20);",
  );
});

test("refusals in one line, and what was found in the same", () => {
  const before = `import { SawhorseError } from "sawhorse";
import { bed } from "../models/bed.ts";
export async function plant(name: string, who: string) {
  const one = await bed.first({ name });
  if (!one) throw new SawhorseError("not_found", "There is no such bed.");
  if (one.owner !== who) {
    throw new SawhorseError("forbidden", "This bed isn’t yours.");
  }
  if (one.isFull) throw new SawhorseError("conflict", "It is full.");
}
`;
  expect(done(before)).toBe(`import { ensureFound, ensure, ensureAllowed } from "sawhorse";
import { bed } from "../models/bed.ts";
export async function plant(name: string, who: string) {
  const one = ensureFound(await bed.first({ name }), "There is no such bed.");
  ensureAllowed(one.owner === who, "This bed isn’t yours.");
  ensure(!one.isFull, "It is full.");
}
`);
});

test("one record of a list on a page, when somebody asked for it", () => {
  const before = `import { Page, useList } from "sawhorse/react";
const a = useList(bed, { where: { id }, limit: 1 }).rows[0];
`;
  expect(seen(before)).toEqual(["useRecord"]);
  expect(done(before)).toBe(before);
  expect(done(before, "useRecord")).toBe(`import { Page, useRecord } from "sawhorse/react";
const a = useRecord(bed, { id });
`);
});

test("a name that the file has already is left alone, and so is what only looks alike", () => {
  const own = "const now = () => new Date().toISOString();\nexport const a = now();";
  expect(done(own)).toBe(own);
  expect(seen(own)).toEqual(["now"]);
  const field =
    'import { range } from "sawhorse/helpers"; const a = { now: new Date().toISOString() };';
  expect(seen(field)).toEqual(["now!"]);
  expect(seen("const a = b.filter(isBoolean); const c = n === 1 ? 2 : 3; if (x) throw e;")).toEqual(
    [],
  );
  expect(seen("const a = (b;")).toEqual([]);
  expect(seen("const a = n === 1 ? t`one seat` : t`${n} seats`;")).toEqual(["pluralize"]);
  expect(seen("const toString = () => 1;")).toEqual([]);
});

test("what needs a look is shown, and done only for the helper somebody names", () => {
  const before =
    "const [a] = await bed.list({ where: { name }, limit: 1 });\nconst b = c.reduce((sum, one) => sum + one.price, 0);";
  expect(seen(before)).toEqual(["first", "sumBy"]);
  expect(done(before, "first")).toBe(
    "const a = await bed.first({ name });\nconst b = c.reduce((sum, one) => sum + one.price, 0);",
  );
  expect(done(before, "sumBy")).toContain('sumBy(c, "price")');
});

test("it knows what people write by hand for words and pages", () => {
  expect(seen('const a = html.replace(/<[^>]+>/g, " ");')).toEqual(["stripHtml"]);
  const typed = "all.filter((one) => one.name.toLowerCase().includes(text.toLowerCase()))";
  expect(seen(`const a = ${typed};`)).toEqual(["searchList"]);
  expect(seen("const a = new ResizeObserver(look);")).toEqual(["useSize"]);
  expect(seen('addEventListener("beforeunload", ask);')).toEqual(["useLeaveWarning"]);
  expect(seen("export const closest = (x: string) => x;")).toEqual(["bestMatch"]);
});
