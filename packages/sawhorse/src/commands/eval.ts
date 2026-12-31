import { existsSync, globSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { SawhorseError } from "@sdk-e/sawhorse-core";
import type { Evaluation, Went } from "../develop/evaluate.ts";
import type { Agent } from "@sdk-e/sawhorse-agents";
import { thingOf } from "../find.ts";
import { load, viteForReading } from "../load.ts";
import { missingFor } from "../project.ts";

/** By the name of the file: how many of how many tries were good. */
type Told = Record<string, Record<string, [good: number, tries: number]>>;
const LAST = ".sawhorse/evals.json";
const IN = "src/evals";
/** How long one case may take. A model is slow. */
const PATIENCE = 300_000;

export interface EvalOptions {
  /** How often each case is tried. A model says something else each time. */
  times: number;
  model?: string | undefined;
}

/** Finds out how good the agents are, with the real models, and says what became worse since the last time. */
export async function evals(
  root: string,
  words: string[],
  { times, model }: EvalOptions,
): Promise<number> {
  const files = globSync(`${IN}/**/*.ts`, { cwd: root })
    .filter((file) => words.length === 0 || words.some((word) => file.includes(word)))
    .toSorted();
  if (files.length === 0)
    throw new SawhorseError(
      "not_found",
      `There is nothing to try in ${IN}. See: sawhorse docs evals`,
    );
  return withAgents(root, model, async (_, bring) => {
    const all: [string, Evaluation][] = [];
    for (const file of files)
      all.push([basename(file, ".ts"), found(await bring(join(root, file)), file)]);
    const told = await tellAll(join(root, LAST), all, times);
    return told.every(([good, tries]) => good === tries) ? 0 : 1;
  });
}

type Bring = (file: string) => Promise<Record<string, unknown>>;
/** Opens the project on a database in memory, with its real models. */
export async function withAgents(
  root: string,
  model: string | undefined,
  work: (agents: Agent[], bring: Bring) => Promise<number>,
): Promise<number> {
  const vite = await viteForReading(root);
  const { config, ...loaded } = await load(vite, root);
  const { open, agentsIn } = await import("../develop/open.ts");
  const { name, parts } = config;
  const close = open({ ...loaded, name, parts, model, patience: PATIENCE });
  try {
    const { stage } = await import("../develop/stage.ts");
    await stage();
    const agents = agentsIn(loaded.things);
    mustHaveKeys(agents);
    return await work(agents, (file) => vite.ssrLoadModule(file));
  } finally {
    await close();
    await vite.close();
  }
}

/** Throws without a real model: a stand-in would pass everything. */
function mustHaveKeys(agents: Agent[]): void {
  const things = agents.map((made) => thingOf(made, { file: "", exported: "" }));
  const [missing] = missingFor(things, {});
  if (missing) throw new SawhorseError("not_configured", missing);
}

async function tellAll(file: string, all: [string, Evaluation][], times: number) {
  const last: Told = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  const told: Told = {};
  for (const [name, one] of all) told[name] = await report(name, one, times, last[name] ?? {});
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify({ ...last, ...told }, null, 2));
  return Object.values(told).flatMap((cases) => Object.values(cases));
}

function found(module: Record<string, unknown>, file: string): Evaluation {
  const one = Object.values(module).find(
    (made) => (made as { kind?: string } | null)?.kind === "evaluation",
  );
  if (one) return one as Evaluation;
  throw new SawhorseError(
    "not_configured",
    `${file} has no evaluation. Write: export default evaluate({ agent, cases: [{ say: "…" }] });`,
  );
}

let people = 0;
async function report(name: string, all: Evaluation, times: number, last: Told[string]) {
  const { tryOut } = await import("../develop/evaluate.ts");
  const told: Told[string] = {};
  const lines: string[] = [];
  let cost = 0;
  for (const one of all.cases) {
    const key = [one.say].flat().join(" / ");
    const went: Went[] = await Promise.all(
      Array.from({ length: times }, () => tryOut(all, one, ++people)),
    );
    const good = went.filter(({ trouble }) => trouble.length === 0).length;
    cost += went.reduce((sum, tried) => sum + tried.cost, 0);
    told[key] = [good, times];
    const before = last[key];
    const was =
      before && before[0] / before[1] !== good / times ? `, last time ${before.join(" of ")}` : "";
    if (good < times || was)
      lines.push(`  ${good === times ? "✓" : "✗"} ${key}  ${good} of ${times}${was}`);
    for (const why of new Set(went.flatMap(({ trouble }) => trouble))) lines.push(`      ${why}`);
  }
  const sum = Object.values(told).reduce((n, [good]) => n + good, 0);
  console.log(
    [
      `  ${name}: ${sum} of ${times * all.cases.length} good, ${cost.toFixed(3)} USD`,
      ...lines,
    ].join("\n"),
  );
  return told;
}
