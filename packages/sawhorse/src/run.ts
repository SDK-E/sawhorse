import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { pathToFileURL } from "node:url";
import { knowMaker } from "@sdk-e/sawhorse-agents";
import { createMachine, SawhorseError } from "@sdk-e/sawhorse-core";
import { answerMcp } from "@sdk-e/sawhorse-agents/mcp";
import { createServer, doable, type ServerOptions } from "@sdk-e/sawhorse-core/http";
import { serve as listen } from "@hono/node-server";
import type { MiddlewareHandler } from "hono";
import { serveStatic } from "hono/serve-static";
import { repairOf, unexpected } from "./errors.ts";
import { withAddOns } from "./add-ons.ts";
import type { Config } from "./config.ts";
import { builtDirOf, thingsIn, type Modules, type Thing, type WordsFile } from "./find.ts";
import { migrate } from "./migrate.ts";
import { peopleOf } from "./people.ts";
import { databaseOf, missingFor, pricesFor, resolveConfig, type FullConfig } from "./project.ts";
import type { Draw } from "./draw.tsx";
import { draw, sayIn, type Answer, type PageRequest } from "./html.ts";
import { match } from "./match.ts";
import { loadWords, splitPath, type WordsSource } from "./words.ts";

/** What `sawhorse build` wrote down, so that a live project searches for nothing. */
export interface Built {
  folder: string;
  /** When it was built. `/healthz` says it, so one sees which version answers. */
  built: string;
  modules: Modules;
  /** Of the project, and of those joined to it. */
  configs: Config[];
  /** The packages of the models, each loaded when it is needed. */
  makers: Readonly<Record<string, () => Promise<Record<string, unknown>>>>;
  pages: string[];
  /** The address of each project: `""`, `"/shop"`. */
  within: string[];
  words: WordsSource[];
  files: Pick<PageRequest, "script" | "more">;
}

/** What the program does instead of serving: `node server.js migrate`, `node server.js live`. Each gives its exit code. */
const ELSE: Readonly<Record<string, (built: Built) => Promise<number>>> = {
  migrate: ({ folder, modules }) =>
    migrate(databaseOf(folder, false), thingsIn(modules), { yes: process.argv.includes("--yes") }),
  live: async ({ folder, modules, configs: [own] }) => {
    const { live } = await import("./live.ts");
    const zone = own?.timeZone ?? "UTC";
    return live(databaseOf(folder, false), thingsIn(modules), zone, process.argv.slice(3));
  },
};
/** Starts a built project: the last line of `dist/server.js` calls this. What is missing is said in one line. */
export const serve = (built: Built): Promise<void> =>
  (ELSE[process.argv[2] ?? ""]?.(built).then(process.exit) ?? run(built)).catch((error: Error) => {
    const repair = repairOf(error);
    console.error(repair ? `✗ ${repair}` : error);
    process.exit(1);
  });

/** Serves the pages and the API, and does the work in the background. */
async function run(built: Built): Promise<void> {
  const { folder, modules, configs, makers, pages, within, words } = built;
  for (const one of Object.entries(makers)) knowMaker(...one);
  let things = thingsIn(modules, (file) => join(folder, builtDirOf(file)));
  const settled = resolveConfig(folder, configs, undefined, words as unknown as WordsFile[]);
  const { name, port, keep, timeZone, longest = 15 } = settled;
  await loadWords(words, settled.languages);
  const machine = await createMachine({
    database: await databaseFor(folder, things, settled),
    keep,
    zone: timeZone,
    longest: longest * 1000,
    only: onlyOf(process.env["ONLY"]),
    find: (one) => doable(things, one),
    say: (error, { id, name: what }) => unexpected(error, `${what}, call ${id}`).message,
  });
  const people = await peopleOf(machine, settled);
  const whole = await withAddOns(machine, settled, things, people, { paths: () => pages });
  things = whole.things;
  await whole.apply(true);
  const rest = createServer({
    machine,
    mcp: answerMcp,
    say: sayIn(settled.languages),
    whoAsks: people.whoAsks,
    auth: people.handler,
    dev: false,
    project: () => ({ name, things, notes: [] }),
    page: pageOf(built, settled, (request) => whole.before.fetch(request)),
  });
  const paths = () => pages;
  whole.before.get("/healthz", async (context, next) => {
    await next();
    if (context.res.ok) context.res = context.json({ status: "ok", built: built.built });
  });
  whole.before.use(publicFiles(folder), redirectToJoined(paths, within));
  whole.before.all("*", ({ req, env }) => rest.fetch(req.raw, env));
  machine.work();
  freeStartupMemory();
  const server = listen({ fetch: whole.before.fetch, port }, () =>
    console.log(`${name} is live on port ${port}`),
  );
  whenStopped(server, async () => {
    await machine.close();
    await whole.end();
  });
}

/** Takes no one in any more, brings what runs to its end, and goes. */
function whenStopped(server: ReturnType<typeof listen>, end: () => Promise<void>): void {
  const stop = async () => {
    server.close();
    if ("closeAllConnections" in server) server.closeAllConnections();
    await end();
    process.exit(0);
  };
  for (const signal of ["SIGTERM", "SIGINT"]) process.once(signal, () => void stop());
}

/** The code that draws pages is loaded with the first page somebody asks for. */
function pageOf(built: Built, config: FullConfig, answer: Answer): ServerOptions["page"] {
  const { folder, pages, files } = built;
  const { name, languages, translated } = config;
  const from = pathToFileURL(join(folder, "pages/pages.js")).href;
  const bring = async (): Promise<Draw> => (await import(/* @vite-ignore */ from)).draw;
  return (address, asked) => {
    const path =
      pages.find((one) => match(one, splitPath(address, languages).path)) ??
      (wantsPage(asked) && "/not-found");
    if (!path) return undefined;
    return () => draw(asked, { ...files, name, languages, translated, path, draw: bring, answer });
  };
}

/** Whether a browser asks for a page, not for a picture or data: only then a missing address gets the page "not found". */
export const wantsPage = ({ headers }: Pick<Request, "headers">): boolean =>
  !!headers.get("accept")?.includes("text/html");

/** With `ONLY=pages` or `ONLY=work` a project runs as two programs: one answers people, the other works in the background. */
function onlyOf(said: string | undefined): "pages" | "work" | undefined {
  if (!said) return undefined;
  if (said === "pages" || said === "work") return said;
  throw new SawhorseError("not_configured", `ONLY is pages or work, not ${said}.`);
}

const has = (pages: string[], address: string): boolean => pages.some((one) => match(one, address));

/** A project joined at `/shop` may have written `/orders` into a mail. Where nothing answers at `/orders`, this leads on to `/shop/orders`. */
export const redirectToJoined =
  (pages: () => string[], within: string[]): MiddlewareHandler =>
  async (context, next) => {
    await next();
    const { req, res } = context;
    if (res.status !== 404 || !wantsPage(req.raw)) return;
    const { pathname, search } = new URL(req.url);
    if (has(pages(), pathname)) return; // a page that says itself that there is nothing
    const from = `${URL.parse(req.header("referer") ?? "")?.pathname}/`;
    const found = within.filter((at) => at && has(pages(), at + pathname));
    const at = found.find((one) => from.startsWith(`${one}/`)) ?? found[0];
    if (at) context.res = context.redirect(at + pathname + search);
  };

/** Serves the files of `public`. Each is read whole: a stream takes 3 MB more memory. */
export const publicFiles = (folder: string) =>
  serveStatic({
    root: join(folder, "public"),
    join,
    mimes: { md: "text/markdown; charset=utf-8" },
    getContent: (file) => readFile(file).catch(() => null),
    onFound: (file, { header }) => {
      const age = file.includes("/public/assets/") ? "max-age=31536000, immutable" : "max-age=300";
      header("cache-control", `public, ${age}`);
    },
  });

/** The address of the database. Throws when anything is missing: better not to start than to fail at the first visitor. */
async function databaseFor(folder: string, things: Thing[], config: Config): Promise<string> {
  const database = databaseOf(folder, false);
  const [missing] = [...missingFor(things, config), ...(await pricesFor(things))];
  if (database && !missing) return database;
  const where = "postgres://… for a server, or file:data for one program on one machine";
  throw new SawhorseError("not_configured", missing ?? `Set DATABASE_URL: ${where}.`);
}

/** Starting leaves 4 MB of garbage, which Node keeps for as long as nobody comes. Collected once, the memory goes back to the machine. */
function freeStartupMemory(): void {
  setFlagsFromString("--expose-gc");
  const all = runInNewContext(
    "() => gc({ type: 'major', execution: 'sync', flavor: 'last-resort' })",
  );
  setTimeout(all, 1000).unref();
}
