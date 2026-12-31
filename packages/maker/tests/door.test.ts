import { expect, test } from "vitest";
import { fullGuide } from "../src/door.ts";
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
