import { globSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import * as helpers from "@sdk-e/sawhorse-helpers";
import { bold, cut, dim, good, YES } from "../terminal.ts";
import { createLook, written, type Code, type Place } from "@sdk-e/sawhorse-helpers/tidy";
import { parseSync } from "vite";

const look = createLook(
  (file, text) => {
    const { program, comments, errors } = parseSync(file, text, { preserveParens: false });
    return errors.length > 0
      ? undefined
      : ({ text, body: program.body, comments } as unknown as Code);
  },
  Object.keys(helpers).filter((name) => name !== "setReader"),
);

/** So many of a kind are shown, until somebody asks for that kind. */
const SHOWN = 3;
type Found = Place & { file: string };
interface Asked {
  name?: string | undefined;
  write: boolean;
  json: boolean;
}

/** Shows code that a helper does in one call. With `write` it changes what means exactly the same, and with the name of a helper all that it has an answer for. */
export async function tidy(root: string, { name, write, json }: Asked): Promise<number> {
  const found: Found[] = [];
  const files = globSync("src/**/*.{ts,tsx}", { cwd: root }).filter(
    (file) => !file.endsWith(".d.ts"),
  );
  let many = 0;
  for (const file of files.toSorted()) {
    const at = join(root, file);
    let text = readFileSync(at, "utf8");
    const { places, changes } = look(file, text, name);
    found.push(...places.map((one) => ({ ...one, file })));
    if (!write || changes.length === 0) continue;
    many += changes.length;
    // What was inside another change comes in the next round.
    for (let next = changes; next.length > 0; next = look(file, text, name).changes)
      text = written(text, next);
    writeFileSync(at, text);
  }
  if (json) console.log(JSON.stringify(found));
  else show(found, name);
  if (!json) console.log(endOf(found, write ? many : undefined, name));
  return 0;
}

function show(found: readonly Found[], name?: string): void {
  const kinds = [...Map.groupBy(found, (one) => one.name)];
  for (const [kind, all] of kinds.toSorted(([, a], [, b]) => b.length - a.length)) {
    const same = all.filter(({ exact }) => exact).length;
    console.log(
      `\n  ${bold(kind)}  ${all.length}${same ? dim(`, ${same} mean exactly the same`) : ""}`,
    );
    const { says } = all.find((one) => one.says) ?? {};
    if (says) console.log(`  ${dim(says)}`);
    for (const one of name ? all : all.slice(0, SHOWN)) {
      console.log(cut(`    ${dim(`${one.file}:${one.line}`)}  ${one.code}`));
      if (one.instead) console.log(cut(`      ${good(one.instead.replace(/\s+/g, " "))}`));
    }
    if (!name && all.length > SHOWN)
      console.log(dim(`    and ${all.length - SHOWN} more: sawhorse tidy ${kind}`));
  }
}

function endOf(found: readonly Found[], changed: number | undefined, name?: string): string {
  if (found.length === 0) return `  ${YES} Nothing here that a helper would do.`;
  if (changed !== undefined)
    return `\n  ${YES} ${changed} changed. Your formatter and your tests come next.\n`;
  const same = found.filter(({ exact }) => exact).length;
  const some = name ? found.filter(({ instead }) => instead).length : same;
  const how = `sawhorse tidy ${name ? `${name} ` : ""}--write`;
  const does = name ? "changes those with an answer" : "changes those that mean exactly the same";
  return some > 0
    ? `\n  ${how} ${does}: ${some}.\n`
    : "\n  A person has to look at each of these.\n";
}
