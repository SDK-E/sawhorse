import { join } from "node:path";
import { expect, test } from "vitest";
import { makerFolder, packageName } from "../src/identity.ts";
import { Repository } from "../src/repository.ts";
import { attempt, run } from "../src/shell.ts";
import { build } from "../src/commands/publish.ts";
import { commit, emptyPart, scratchFolder } from "./scratch.ts";

/** Asked by architecture 7: if what Maker makes does not start, Maker is not published. */
test("an empty part, made by the Maker that lies here, is green", { timeout: 120_000 }, () => {
  const packed = scratchFolder();
  build(new Repository(makerFolder));
  run(makerFolder, "pnpm", "pack", "--out", join(packed, "maker.tgz"));
  const part = emptyPart();
  part.manifest = {
    ...part.manifest,
    devDependencies: { [packageName("maker")]: `file:${join(packed, "maker.tgz")}` },
  };
  run(part.folder, "pnpm", "install", "--no-frozen-lockfile", "--ignore-scripts");
  commit(part.folder, "chore: installed");
  expect(attempt(part.folder, "pnpm", "maker", "check")).toEqual({
    ok: true,
    output: expect.stringContaining("sample: green"),
  });

  // Right for the program itself, but its type file can't be written: that is red here, not at the release.
  part.write(
    "src/part.ts",
    "/** Which. */\nexport const part = class {\n  private secret = 1;\n  read = () => this.secret;\n};\n",
  );
  part.write("tests/door.test.ts", 'import { test } from "vitest";\n\ntest("none", () => {});\n');
  expect(attempt(part.folder, "pnpm", "maker", "check")).toEqual({
    ok: false,
    output: expect.stringMatching(/build:\n.*TS4094/),
  });
});
