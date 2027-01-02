import { spawnSync } from "node:child_process";
import {
  existsSync,
  globSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { SawhorseError } from "@sdk-e/sawhorse-core";
import { bold, choose, dim, YES } from "../terminal.ts";

const SKELETONS = join(import.meta.dirname, "../../skeletons");

/** The templates: what each makes, and the file to change first. */
export const TEMPLATES = {
  web: ["a web app: people sign in, share lists and vote", "src/models/idea.ts"],
  agent: ["an agent with tools, a list it works on, and a chat", "src/agents/planner.ts"],
  api: ["an API: actions, keys and their description", "src/actions/send-parcel.ts"],
  site: ["a website: texts in Markdown and a form", "src/pages/index.tsx"],
  empty: ["nothing but the folders", "src/pages"],
} as const;
type Template = keyof typeof TEMPLATES;
const isTemplate = (name: string): name is Template => name in TEMPLATES;

/** Makes a new project that runs as it is. Without a template it asks for one, and takes the first where nobody can answer. */
export async function create(
  where: string,
  { install, template: asked }: { install: boolean; template?: string | undefined },
): Promise<number> {
  const folder = resolve(where);
  if (existsSync(folder) && readdirSync(folder).some((file) => file !== ".git"))
    throw new SawhorseError("conflict", `${where} is there and is not empty. Take another name.`);
  const template = await templateOf(asked);
  const name = write(folder, template);
  const manager = managerOf();
  keepRegistry(manager, folder);
  if (install) installWith(manager, folder);
  const enter = folder === process.cwd() ? [] : [`cd ${where}`];
  const steps = [
    ...enter,
    ...(install ? [] : [`${manager} install`]),
    `${manager === "npm" ? "npm run" : manager} dev`,
  ];
  console.log(`\n  ${YES} ${bold(name)} is ready, ${TEMPLATES[template][0]}.\n`);
  for (const step of steps) console.log(`    ${bold(step)}`);
  console.log(dim(`\n  Then change ${TEMPLATES[template][1]} and see what happens.\n`));
  return 0;
}

/** The package manager this command was started with. */
export const managerOf = (): string =>
  /^(pnpm|npm|yarn|bun)/.exec(process.env["npm_config_user_agent"] ?? "")?.[0] ?? "pnpm";

async function templateOf(asked: string | undefined): Promise<Template> {
  const lines = Object.entries(TEMPLATES).map(([name, [says]]) => [name, says] as const);
  const name = asked ?? (await choose("What are you building?", lines));
  if (isTemplate(name)) return name;
  const all = Object.keys(TEMPLATES).join(", ");
  throw new SawhorseError("invalid_input", `There is no template "${name}". Take one of ${all}.`);
}

/** As people read it: of the folder `music-room`, "Music room". */
export function titleOf(folder: string): string {
  const words = folder.replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1) || "My project";
}

/** Copies what all projects have in common, and the template over it. Gives the name of the project. */
function write(folder: string, template: Template): string {
  const name = basename(folder)
    .toLowerCase()
    .replace(/[^a-z\d-]+/g, "-");
  const title = titleOf(basename(folder));
  const { version } = JSON.parse(readFileSync(join(SKELETONS, "../package.json"), "utf8"));
  for (const from of ["all", template].map((one) => join(SKELETONS, one)))
    for (const file of globSync("**/*", { cwd: from })) {
      if (statSync(join(from, file)).isDirectory()) continue;
      // A package leaves out files that begin with a dot, so they wait under another name.
      const to = join(folder, dirname(file), basename(file).replace(/^_/, "."));
      mkdirSync(dirname(to), { recursive: true });
      const text = readFileSync(join(from, file), "utf8").replaceAll("{{title}}", title);
      writeFileSync(to, text.replaceAll("{{name}}", name).replaceAll("{{version}}", version));
    }
  mkdirSync(join(folder, "src/pages"), { recursive: true });
  return name;
}

/** Writes the registry our packages come from into the new project, where the person has set one of their own. */
function keepRegistry(manager: string, folder: string): void {
  const ask = `${manager} config get @sdk-e:registry`;
  const registry = spawnSync(ask, { encoding: "utf8", shell: true }).stdout.trim();
  if (URL.canParse(registry))
    writeFileSync(join(folder, ".npmrc"), `@sdk-e:registry=${registry}\n`);
}

/** Installs the packages. Prints what the package manager said only when it failed. */
export function installWith(manager: string, folder: string): void {
  console.log(`  ${manager} brings what it needs …`);
  const { status, stdout, stderr } = spawnSync(manager, ["install"], {
    cwd: folder,
    encoding: "utf8",
    shell: process.platform === "win32",
  });
  if (status === 0) return;
  console.error(`${stdout}${stderr}`);
  throw new SawhorseError(
    "unexpected",
    `${manager} install failed, see above. The project is there: go into it, repair that and run ${manager} install again.`,
  );
}
