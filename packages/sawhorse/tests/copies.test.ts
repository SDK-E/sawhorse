import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { addOnPackages, inlineFiles } from "../src/vite.ts";

test("an add-on is there once for all projects, another package stays with each", () => {
  const root = mkdtempSync(join(tmpdir(), "copies-"));
  const write = (at: string, more: object) => {
    mkdirSync(join(root, at), { recursive: true });
    writeFileSync(join(root, at, "package.json"), JSON.stringify(more));
  };
  write(".", { dependencies: { "@you/prices": "1", dates: "1", gone: "1" } });
  write("node_modules/@you/prices", { peerDependencies: { sawhorse: "*" } });
  write("node_modules/dates", {});
  expect(addOnPackages(root)).toEqual(["@you/prices"]);
});

const read = (name: string, more = "") =>
  `return readFileSync(new URL('./${name}', import.meta.url)${more});`;
test("a file lying beside a library's code comes along into the built program", () => {
  const root = mkdtempSync(join(tmpdir(), "beside-"));
  writeFileSync(join(root, "table.bin"), Buffer.from([0, 255, 7]));
  writeFileSync(join(root, "words.txt"), "Grüße");
  const run = (text: string): unknown => new Function(inlineFiles(text, join(root, "index.js")))();
  expect(run(read("table.bin"))).toEqual(Buffer.from([0, 255, 7]));
  expect(run(read("words.txt", ', "utf8"'))).toBe("Grüße");
  expect(inlineFiles(read("gone.txt"), join(root, "index.js"))).toBe(read("gone.txt"));
});
