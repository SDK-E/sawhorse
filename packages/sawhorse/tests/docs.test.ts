import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";
import * as main from "../src/index.ts";
import * as react from "../src/react.ts";

const DOORS: Record<string, object> = { sawhorse: main, "sawhorse/react": react };

test("what the docs bring in is there", () => {
  const missing = readdirSync("docs").flatMap((file) => {
    const text = readFileSync(`docs/${file}`, "utf8");
    return [...text.matchAll(/^import \{([^}]+)\} from "(sawhorse(?:\/react)?)";/gm)].flatMap(
      ([, names = "", from = ""]) =>
        names
          .split(",")
          .map((name) => name.trim().split(" as ")[0]!)
          .filter((name) => name && !name.startsWith("type ") && !(name in DOORS[from]!))
          .map((name) => `${file}: ${name} from ${from}`),
    );
  });
  expect(missing).toEqual([]);
});
