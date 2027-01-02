import { inspect } from "node:util";
import { compileFunction } from "node:vm";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { SawhorseError, type Context } from "@sdk-e/sawhorse-core";
import type { Hono } from "hono";
import type { ViteDevServer } from "vite";
import type { Assembled } from "../add-ons.ts";
import { guestOf } from "../commands/guest.ts";
import { asProject, notify, people, sql, start, undo } from "../parts.ts";
import { fake } from "./fake.ts";
import { person } from "./person.ts";
import { sample } from "./sample.ts";
import { did, setStage, type Stage } from "./stage.ts";

/** The project that runs in `sawhorse dev`. */
interface Running extends Pick<Stage, "machine" | "whoAsks"> {
  root: string;
  vite: ViteDevServer;
  /** The mails it showed, the last one first. */
  mails: readonly string[];
  whole: () => Assembled;
}
interface Workshop extends Stage {
  root: string;
  /** The secret that only the terminal of this computer has. */
  key: string;
}

/** The addresses behind `sawhorse seed` and `sawhorse console`. They run any code that is sent, so they need the secret of this computer's terminal, which no page has. */
export function addWorkshop(before: Hono, { whole, mails, vite, ...running }: Running): void {
  const { root } = running;
  const shop: Workshop = {
    ...running,
    key: guestOf(root),
    things: () => whole().things,
    answer: (request) => whole().before.fetch(request),
    codeFor: (email) =>
      mails.map((mail) => mail.split(`Mail to ${email}: `)[1]?.slice(0, 6)).find(Boolean),
  };
  setStage(async () => shop);
  const read = () => vite.ssrLoadModule(join(root, SEED));
  const kept: Record<string, unknown> = {};
  const works = {
    seed: ({ fresh }: { fresh: boolean }) => seed(shop, read, fresh),
    console: (line: Line) => evaluate(shop, line, kept),
  };
  before.post("/_dev/workshop/:what", async (c) => {
    if (c.req.header("x-terminal") !== shop.key)
      throw new SawhorseError("forbidden", "Only the terminal of this computer may do this.");
    const work = works[c.req.param("what") as keyof typeof works];
    return c.json(await work(await c.req.json()));
  });
}

/** Whether the database is on this computer. `--fresh` never empties another one. */
function isHere(address = "file:"): boolean {
  if (address.startsWith("file:")) return true;
  const { hostname, searchParams } = new URL(address);
  return /^(?:localhost|127\.0\.0\.1|\[::1\]|\/.*)$/.test(searchParams.get("host") ?? hostname);
}
const SEED = "src/seed.ts";
const EXAMPLE =
  'export default async () => { const ana = await person("ana@example.com"); await ana.run(() => sample(plant, 20)); };';

/** Runs src/seed.ts, and says how many records of each model are new. */
async function seed(
  { root, machine, things }: Workshop,
  read: () => Promise<Record<string, unknown>>,
  fresh: boolean,
) {
  const { default: work } = existsSync(join(root, SEED)) ? await read() : {};
  if (typeof work !== "function")
    throw new SawhorseError("not_configured", `Write ${SEED}: ${EXAMPLE}`);
  const models = things().filter(
    ({ kind, file }) => kind === "model" && !file.startsWith("add-on"),
  );
  const tables = models.map(({ name }) => `"${name.replaceAll("-", "_")}"`);
  if (fresh && !isHere(process.env["DATABASE_URL"]))
    throw new SawhorseError(
      "forbidden",
      "DATABASE_URL leads to another computer. --fresh empties only what is on this one.",
    );
  if (fresh && tables.length > 0) await machine.rows(`truncate ${tables.join(", ")} cascade`);
  const count = async (table: string) =>
    (await machine.rows<{ n: number }>(`select count(*)::int as n from ${table}`))[0]!.n;
  const had = await Promise.all(tables.map(count));
  await work();
  const has = await Promise.all(tables.map(count));
  return { made: Object.fromEntries(models.map(({ name }, i) => [name, has[i]! - had[i]!])) };
}

/** What a line can use besides what is in the project. */
const OURS = { asProject, notify, people, sql, start, undo, person, sample, fake };
/** The names a line can use: what the files of the project export, and what earlier lines kept. */
const scopeOf = (names: Record<string, unknown>, keep: Record<string, unknown>) =>
  new Proxy(keep, {
    has: (_, name) => typeof name === "string" && !(name in globalThis),
    get(_, name) {
      if (typeof name === "symbol") return undefined;
      if (name in keep || name in names) return keep[name] ?? names[name];
      throw new ReferenceError(`Nothing here is called ${name}.`);
    },
  });

const around = (body: string): Function =>
  compileFunction(`with (scope) { return (async () => { ${body}\n })() }`, ["scope"]);
interface Line {
  line: string;
  colors: boolean;
}
/** Turns a line into a function that gives its value, or only runs it when it has none. */
function compiled(line: string): Function {
  const last = line.lastIndexOf(";") + 1;
  // The value of a line is that of its last expression.
  for (const body of [
    `return (${line}\n)`,
    `${line.slice(0, last)} return (${line.slice(last)}\n)`,
  ])
    try {
      return around(body);
    } catch {}
  return around(line);
}

/** Runs one line as the guest at the terminal. It is one call, so all of it is saved or nothing. */
async function evaluate(shop: Workshop, { line, colors }: Line, keep: Record<string, unknown>) {
  const { key, things, whoAsks } = shop;
  const names = Object.fromEntries(
    things()
      .map(({ exported, made }) => [exported, made])
      .toReversed(),
  );
  try {
    const work = compiled(
      line
        .trim()
        .replace(/;$/, "")
        .replace(/^(?:const|let|var)\s+(?=[\w$]+\s*=)/, ""),
    );
    const me = await whoAsks(
      new Request("http://localhost/_dev/console", { headers: { cookie: `guest=${key}` } }),
    );
    let value: unknown;
    await did(me, async ({ call }: Context) => {
      const run: Context["call"] = (what, input) => call(what, input ?? ({} as typeof input));
      value = await work(scopeOf({ ...OURS, ...names, run }, keep));
    });
    keep["_"] = value;
    return { shown: value === undefined ? "" : inspect(value, { depth: 4, colors }) };
  } catch (error) {
    return { trouble: (error as Error).message };
  }
}
