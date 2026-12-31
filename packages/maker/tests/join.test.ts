import { join as path } from "node:path";
import { expect, test } from "vitest";
import { join } from "../src/commands/join.ts";
import { Repository } from "../src/repository.ts";
import { commit, emptyPart, git, scratchFolder } from "./scratch.ts";

/** A code host with one part, and a builder's copy with a change on it, sent as pull request 1. */
function changed(change: (part: Repository) => void, meanwhile: (part: Repository) => void) {
  const host = scratchFolder();
  const part = emptyPart();
  git(host, "init", "--quiet", "--bare", "--initial-branch", "main");
  git(part.folder, "remote", "add", "origin", host);
  git(part.folder, "push", "--quiet", "origin", "main");
  git(part.folder, "switch", "--quiet", "--create", "mine");
  change(part);
  commit(part.folder, "mine");
  git(part.folder, "push", "--quiet", "origin", "HEAD:refs/pull/1/head");
  git(part.folder, "switch", "--quiet", "main");
  meanwhile(part);
  commit(part.folder, "theirs");
  git(part.folder, "push", "--quiet", "origin", "main");
  const machine = path(scratchFolder(), "machine");
  git(host, "clone", "--quiet", host, machine);
  return new Repository(machine);
}

const line = (name: string) => `export { ${name} } from "./${name}.ts"; // asked by: Forms\n`;
const addToDoor = (name: string) => (part: Repository) =>
  part.write("src/index.ts", part.read("src/index.ts") + line(name));
const say = (text: string) => (part: Repository) =>
  part.write(
    "src/part.ts",
    `export const part = "${text}";
`,
  );
const takes = (name: string) => (part: Repository) =>
  part.write("package.json", part.read("package.json").replace("{", `{\n  "${name}": true,`));

test("two changes that both add to the door land without meeting", () => {
  const machine = changed(addToDoor("mine"), addToDoor("theirs"));
  join(machine, "1");
  expect(machine.read("src/index.ts")).toContain(line("mine"));
  expect(machine.read("src/index.ts")).toContain(line("theirs"));
});

test("two changes of the same line are a collision, and it says where", () => {
  const machine = changed(say("mine"), say("theirs"));
  expect(() => join(machine, "1")).toThrow(/COLLISION in src\/part\.ts/);
});

test("two changes that take a part on the same line are a collision too, and can be reported", () => {
  const machine = changed(takes("mine"), takes("theirs"));
  expect(() => join(machine, "1")).toThrow(/COLLISION in package\.json/);
  expect(machine.part).toBe("sample");
});

test("a changelog written by hand is refused", () => {
  const machine = changed((part) => part.write("CHANGELOG.md", "# Mine\n"), addToDoor("theirs"));
  expect(() => join(machine, "1")).toThrow(/written by the machine/);
});
