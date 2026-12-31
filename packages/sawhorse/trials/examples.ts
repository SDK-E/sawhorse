// Puts every example of the documentation that names its file into a new project, and checks and builds it.
// node trials/examples.ts <an installed project>
import { execFileSync } from "node:child_process";
import { globSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const project = process.argv[2]!;
let files = 0;
for (const page of globSync("docs/*.md")) {
  for (const [, text] of readFileSync(page, "utf8").matchAll(/```tsx?\n([\s\S]*?)```/g)) {
    const file = /^\/\/ (src\/\S+)/.exec(text!)?.[1];
    if (!file) continue;
    mkdirSync(dirname(join(project, file)), { recursive: true });
    writeFileSync(join(project, file), text!);
    files += 1;
  }
}
const run = (...args: string[]) =>
  console.log(execFileSync(process.execPath, args, { cwd: project, encoding: "utf8" }));
run("node_modules/typescript/bin/tsc");
rmSync(join(project, "src/agents/clerk.ts")); // it needs the packages of a chat
run("node_modules/sawhorse/dist/cli.js", "build");
run("node_modules/sawhorse/dist/cli.js", "list");
console.log(`${files} examples hold.`);
