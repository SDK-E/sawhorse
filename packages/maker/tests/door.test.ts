import { expect, test } from "vitest";
import { fullGuide } from "../src/door.ts";
import { Repository } from "../src/repository.ts";
import { guide } from "../src/rules/guide.ts";
import { emptyPart } from "./scratch.ts";

test("the guide lists the door by itself, with what each name is for", () => {
  const part = emptyPart();
  part.write(
    "src/format.ts",
    `/** Where it begins. */\nexport type Start = number;\n\n/**\n * As text,\n * for people.\n *\n * More for whoever repairs it.\n */\nexport function format(\n  from: Start,\n): string {\n  return String(from);\n}\n`,
  );
  part.write(
    "src/index.ts",
    'export { format, type Start } from "./format.ts"; // for: chatbot, booking site\n',
  );
  expect(fullGuide(part)).toMatch(
    /## What it offers\n\n- `format\( from: Start, \): string`: As text, for people\.\n- `Start`: Where it begins\.\n$/,
  );
});

test("a part with very many names has a list of its own", () => {
  const part = emptyPart();
  const manifest = JSON.parse(part.read("package.json")) as { maker?: object };
  part.write(
    "package.json",
    JSON.stringify({ ...manifest, maker: { ...manifest.maker, list: "ALL.md" } }),
  );
  part.write("GUIDE.md", "# many\n");
  expect(fullGuide(new Repository(part.folder))).toBe(
    "# many\n\nEverything it offers, with examples: ALL.md\n",
  );
  expect(guide.find(new Repository(part.folder))).toEqual([
    "ALL.md is missing. maker.list in package.json names it.",
  ]);
});
