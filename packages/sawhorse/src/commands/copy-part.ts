import { existsSync, globSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { unique } from "@sdk-e/sawhorse-helpers";
import { SawhorseError } from "@sdk-e/sawhorse-core";
import { meant } from "@sdk-e/sawhorse-core/http";
import { dim, YES } from "../terminal.ts";

const KIT = createRequire(import.meta.url).resolve("@sdk-e/sawhorse-screens/package.json");
const EXAMPLES = join(dirname(KIT), "examples");
const packagesOf = (file: string): Record<string, string> =>
  JSON.parse(readFileSync(file, "utf8")).dependencies ?? {};
const textOf = (file: string) => readFileSync(join(EXAMPLES, file), "utf8");
const importsOf = (file: string) =>
  [...textOf(file).matchAll(/from "([^"]+)"/g)].map(([, one]) => one!);

/** The file, and those beside it that it leans on. */
const withNeighbours = (file: string): string[] => [
  file,
  ...importsOf(file)
    .filter((one) => one.startsWith("./"))
    .flatMap((one) => withNeighbours(one.slice(2))),
];

/** In a project both parts have another name. */
const ofProject = (text: string): string =>
  text
    .replaceAll(/"@[^"]*screens"/g, '"sawhorse/react"')
    .replaceAll(/"@[^"]*helpers"/g, '"sawhorse/helpers"');

/** What each example is for, as the kit's own list says it. */
function tellAll(): number {
  for (const [, need, files] of textOf("README.md").matchAll(
    /^\| (?!You need|-)(.+?) +\| (.+?) +\|$/gm,
  ))
    console.log(`  ${files!.replaceAll(/`|\.tsx| \(.*?\)/g, "")}\n    ${dim(need!)}`);
  return 0;
}

/** Copies an example of the kit into the project. From then on it is the project's own. */
export function copyPart(root: string, name: string): number {
  const all = globSync("*.tsx", { cwd: EXAMPLES }).map((file) => file.slice(0, -4));
  if (name === "list") return tellAll();
  if (!all.includes(name)) {
    const words = `There is no example "${name}".${meant(name, all)} Choose: ${all.toSorted().join(", ")}. What each is for: pnpm sawhorse make part list.`;
    throw new SawhorseError("not_found", words);
  }
  const place = (file: string) => join(root, "src/parts", file);
  if (existsSync(place(`${name}.tsx`)))
    throw new SawhorseError("conflict", `src/parts/${name}.tsx is there already.`);
  mkdirSync(place(""), { recursive: true });
  const files = unique(withNeighbours(`${name}.tsx`)).filter((file) => !existsSync(place(file)));
  for (const file of files) {
    writeFileSync(place(file), ofProject(textOf(file)));
    console.log(`  ${YES} src/parts/${file}`);
  }
  const [mine, kits] = [packagesOf(join(root, "package.json")), packagesOf(KIT)];
  const lacks = unique(files.flatMap(importsOf))
    .filter((one) => !/^\.|^react$|(screens|helpers)$/.test(one) && !mine[one])
    .map((one) => (kits[one] ? `${one}@${kits[one]}` : one));
  if (lacks.length > 0) console.log(dim(`  It needs: pnpm add ${lacks.join(" ")}`));
  return 0;
}
