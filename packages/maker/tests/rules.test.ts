import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { hasHome, packageName } from "../src/identity.ts";
import type { Repository } from "../src/repository.ts";
import { rules } from "../src/rules/index.ts";
import { scripts } from "../src/rules/scripts.ts";
import { attempt, run } from "../src/shell.ts";
import { emptyPart } from "./scratch.ts";

afterEach(() => vi.unstubAllEnvs());

const broken = (repository: Repository) =>
  rules.filter((rule) => rule.find(repository).length > 0).map((rule) => rule.name);

test("an empty part keeps every rule", () => {
  expect(broken(emptyPart())).toEqual([]);
});

test("a door that says more than who asked is refused, with its line", () => {
  const part = emptyPart();
  part.write("src/part.ts", "/** Which. */\nexport const part = 1;\n");
  part.write(
    "src/index.ts",
    'export { part } from "./part.ts"; // asked by: Forms\nexport const b = 1;\n',
  );
  expect(rules[0]?.find(part)).toEqual([expect.stringContaining("src/index.ts:2")]);
});

test("a door is for two kinds of project of different families", () => {
  const part = emptyPart();
  part.write("src/part.ts", "/** Which. */\nexport const part = 1;\n");
  const found = (kinds: string) => {
    part.write("src/index.ts", `export { part } from "./part.ts"; // for: ${kinds}\n`);
    return rules[0]?.find(part);
  };
  expect(found("online shop, habit tracker")).toEqual([]);
  expect(found("online shop, marketplace")).toEqual([expect.stringContaining("two kinds")]);
  expect(found("our platform, chatbot")).toEqual([expect.stringContaining("our platform is no")]);
});

test("a name nobody explains is refused", () => {
  const part = emptyPart();
  part.write("src/part.ts", "export const part = 1;\n");
  expect(broken(part)).toEqual(["door"]);
});

test("a guide above 800 tokens is refused", () => {
  const part = emptyPart();
  part.write("GUIDE.md", "word ".repeat(700));
  expect(broken(part)).toEqual(["guide"]);
});

test("a part may not lean on its own floor", () => {
  const part = emptyPart();
  part.manifest = { ...part.manifest, peerDependencies: { [packageName("beside")]: ">=0.1.0" } };
  const beside = join(part.folder, "node_modules", packageName("beside"));
  mkdirSync(beside, { recursive: true });
  writeFileSync(
    join(beside, "package.json"),
    JSON.stringify({ name: packageName("beside"), maker: { floor: 2 } }),
  );
  expect(broken(part)).toEqual(["floors"]);
});

test("two copies of one part are refused", () => {
  const part = emptyPart();
  part.write(
    "pnpm-lock.yaml",
    `packages:\n\n  '${packageName("core")}@0.1.0':\n\n  '${packageName("core")}@0.2.0':\n`,
  );
  expect(broken(part)).toEqual(["one copy"]);
});

test("a word of the platform is found, once the machine's settings name it", () => {
  const part = emptyPart();
  part.write("src/part.ts", '/** Which. */\nexport const part = "Acme";\n');
  expect(broken(part)).toEqual([]);
  vi.stubEnv("FORBIDDEN_WORDS", "acme, other");
  expect(broken(part)).toEqual(["words"]);
});

test("a package with a script nobody decided on is red in the change that brings it", () => {
  const part = emptyPart();
  mkdirSync(join(part.folder, "brought"));
  part.write(
    "brought/package.json",
    JSON.stringify({ name: "brought", version: "1.0.0", scripts: { postinstall: "exit 1" } }),
  );
  run(join(part.folder, "brought"), "pnpm", "pack", "--out", "../brought.tgz");
  part.write(
    "package.json",
    JSON.stringify({ name: "sample", dependencies: { brought: "file:brought.tgz" } }),
  );
  const install = (...how: string[]) =>
    attempt(part.folder, "pnpm", "install", "--offline", ...how);
  // As the road does it for a change: without scripts, so the install itself says nothing.
  expect(install("--ignore-scripts")).toMatchObject({ ok: true });
  expect(scripts.find(part)).toEqual([expect.stringContaining('"brought": false')]);
  part.write(
    "pnpm-workspace.yaml",
    `${part.read("pnpm-workspace.yaml")}allowBuilds:\n  brought: false\n`,
  );
  expect(install()).toMatchObject({ ok: true });
  expect(scripts.find(part)).toEqual([]);
});

// In the public copy the licence and what goes with it stand once, above all parts.
test.runIf(hasHome)("a common file changed by hand is found", () => {
  const part = emptyPart();
  part.write("LICENSE", "Take it.\n");
  expect(broken(part)).toEqual(["kept alike"]);
});

test("a part that names its size is held to it; empty lines and comments are free", () => {
  const part = emptyPart();
  part.manifest = { ...part.manifest, maker: { floor: 1, lines: 3 } };
  part.write(
    "src/part.ts",
    "/** Which. */\n// why\n\nexport const part = 1;\nexport const b = 1;\n",
  );
  part.write("src/index.ts", 'export { part } from "./part.ts"; // for: quiz, blog\n');
  const size = rules.find(({ name }) => name === "size");
  expect(size?.find(part)).toEqual([]);
  part.write("src/more.ts", "export const c = 1;\n");
  expect(size?.find(part)).toEqual([expect.stringContaining("4 lines of code, 3 at most")]);
});

test("a library's name may go through the door as it is, with a sentence", () => {
  const part = emptyPart();
  part.write("src/part.ts", '/** Checks an input. */\nexport { z } from "zod";\n');
  part.write("src/index.ts", 'export { z } from "./part.ts"; // for: quiz, blog\n');
  expect(rules[0]?.find(part)).toEqual([]);
});
