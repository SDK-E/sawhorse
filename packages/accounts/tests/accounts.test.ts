import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { signIn } from "sawhorse/test";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { accounts } from "../src/index.ts";

const OURS = join(import.meta.dirname, "..");
const PORT = "4783";
const url = `http://localhost:${PORT}`;
const project = mkdtempSync(join(tmpdir(), "accounts-"));
let running: ChildProcess;

beforeAll(async () => {
  const tsc = createRequire(import.meta.resolve("@sdk-e/sawhorse-maker/package.json"));
  const compiler = join(dirname(tsc.resolve("typescript/package.json")), "bin/tsc");
  execFileSync(process.execPath, [compiler, "-p", "tsconfig.build.json"], { cwd: OURS });
  const files = {
    "package.json": `{ "type": "module" }`,
    "sawhorse.config.ts": `import { accounts } from "@sdk-e/sawhorse-accounts";
import { config } from "sawhorse";
export default config({ name: "Mill", auth: { apiKeys: true }, languages: ["en", "fr"], addOns: [accounts()] });`,
    "src/pages/layout.tsx": `export default ({ children }) => <div><b>The mill</b>{children}</div>;`,
    "src/pages/account/devices.tsx": `import { Page } from "sawhorse/react";
export default () => <Page title="My own page" />;`,
  };
  mkdirSync(join(project, "src/pages/account"), { recursive: true });
  for (const [file, text] of Object.entries(files)) writeFileSync(join(project, file), text);
  mkdirSync(join(project, "node_modules/@sdk-e"), { recursive: true });
  symlinkSync(OURS, join(project, "node_modules/@sdk-e/sawhorse-accounts"));
  for (const name of ["sawhorse", "react", "react-dom"])
    symlinkSync(join(OURS, "node_modules", name), join(project, "node_modules", name));
  const cli = join(OURS, "node_modules/sawhorse/dist/cli.js");
  running = spawn(process.execPath, [cli, "dev", "--port", PORT], { cwd: project });
  await vi.waitUntil(() => fetch(url).catch(() => null), { timeout: 40_000, interval: 200 });
}, 60_000);
afterAll(() => {
  running.kill("SIGKILL");
  rmSync(project, { recursive: true, force: true });
});

test("the pages stand in the project's frame, one by one replaceable, in the visitor's language", async () => {
  const ana = await signIn(url, "ana@example.test");
  const read = async (path: string) => {
    const answer = await ana(path);
    return `${answer.status} ${await answer.text()}`;
  };
  expect(await read("/account")).toMatch(/^200 .*The mill.*ana@example\.test.*Keys for programs/s);
  expect(await read("/fr/account")).toMatch(/<title>Votre compte<.*Clés pour programmes/s);
  expect(await read("/account/devices")).toContain("My own page");
  expect(await read("/account/organization")).toMatch(/^404/); // it isn't on
}, 40_000);

test("every sentence is there in every language", () => {
  const { words = "" } = accounts();
  const [first, ...others] = ["fr", "es", "de", "ar"].map((language) =>
    Object.keys(JSON.parse(readFileSync(join(words, `${language}.json`), "utf8"))).toSorted(),
  );
  for (const one of others) expect(one).toEqual(first);
});
