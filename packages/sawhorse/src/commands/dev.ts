import { createServer as createHttp, type RequestListener, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { getRequestListener } from "@hono/node-server";
import { createMachine } from "@sdk-e/sawhorse-core";
import { answerMcp } from "@sdk-e/sawhorse-agents/mcp";
import { createServer, doable, type ServerOptions } from "@sdk-e/sawhorse-core/http";
import type { Hono } from "hono";
import {
  createServer as createVite,
  isCSSRequest,
  type EnvironmentModuleNode,
  type RunnableDevEnvironment,
  type ViteDevServer,
} from "vite";
import { withAddOns, type Assembled } from "../add-ons.ts";
import { brokeInDev } from "../errors.ts";
import { frameOf, pagesOf, shownOf, type PageFile, type Thing } from "../find.ts";
import type { Draw } from "../draw.tsx";
import { draw, sayIn, type Answer } from "../html.ts";
import { load, type Loaded } from "../load.ts";
import { peopleInDev } from "../people.ts";
import { CONFIG, databaseOf, notesOn, type FullConfig } from "../project.ts";
import { bold, dim, NO, YES } from "../terminal.ts";
import { addWorkshop } from "../develop/workshop.ts";
import { FREE } from "../develop/stage.ts";
import { redirectToJoined, publicFiles, wantsPage } from "../run.ts";
import { match } from "../match.ts";
import { CLIENT, PAGES, viteConfig } from "../vite.ts";
import { splitPath } from "../words.ts";

/** The file with the address of the project that runs in `dev`. */
export const ADDRESS_FILE = ".sawhorse/address";

interface Project extends Loaded {
  vite: ViteDevServer;
  /** What is wrong with the last change, as long as it isn't repaired. */
  trouble: string | undefined;
  /** Changes the tables and the sign-in too, before anything else sees the change. */
  apply?: (loaded: Loaded) => Promise<void>;
}

/** Reads the project, and again each time one of its files changes. */
async function watch(root: string, http: Server): Promise<Project> {
  const vite = await createVite({
    ...viteConfig({
      root,
      dev: true,
      things: () => project.things,
      config: () => project.config,
    }),
    server: {
      middlewareMode: true,
      cors: false,
      // Changes are told over the same port, so that two projects don't meet on another one.
      hmr: { server: http },
      watch: { ignored: ["**/.sawhorse/**", "**/dist/**"] },
    },
  });
  const project: Project = { vite, ...(await load(vite, root)), trouble: undefined };
  addJoined(vite, root, project.config);
  const again = async () => {
    // The list of the pages may have changed, and what the server drew with is old.
    for (const { moduleGraph } of [vite.environments.client, drawing(vite)])
      moduleGraph.invalidateAll();
    drawing(vite).runner.clearCache();
    try {
      const loaded = await load(vite, root);
      addJoined(vite, root, loaded.config);
      await project.apply?.(loaded);
      Object.assign(project, loaded);
      if (project.trouble) console.log(`  ${YES} Repaired.`);
      project.trouble = undefined;
    } catch (error) {
      project.trouble = (error as Error).message;
      // Whoever looks at a page sees it there too.
      vite.ws.send({ type: "error", err: { message: project.trouble, stack: "" } });
      console.error(
        `\n  ${NO} ${project.trouble}\n    What ran before goes on until this is repaired.`,
      );
    }
  };
  let soon: NodeJS.Timeout | undefined;
  vite.watcher.add(join(root, ".env"));
  vite.watcher.on("all", (_, file) => {
    if (!/[\\/]src[\\/]|\.env$|sawhorse\.config\.ts$/.test(file)) return;
    clearTimeout(soon);
    soon = setTimeout(() => void again(), 50);
  });
  return project;
}

const joinedFolders = (root: string, { parts }: FullConfig): string[] =>
  parts.filter(({ at }) => at).map(({ dir }) => join(root, dir));

/** Joined projects lie in other folders: Vite has to serve and watch those as well. */
function addJoined({ config, watcher }: ViteDevServer, root: string, settled: FullConfig): void {
  const folders = joinedFolders(root, settled);
  config.server.fs.allow.push(...folders);
  watcher.add(folders.flatMap((folder) => [join(folder, "src"), join(folder, CONFIG)]));
}
/** Serves the `public` folders of joined projects, and leads their own addresses to where they are now. */
function serveJoined(before: Hono, root: string, config: FullConfig): void {
  const pages = () => pagesOf(root, config).map(({ path }) => path);
  const within = config.parts.map(({ at }) => at);
  before.use(...joinedFolders(root, config).map(publicFiles), redirectToJoined(pages, within));
}

/** Answers with a page, in development: drawn from the files as they are now. */
const pageOf =
  (root: string, project: Project, answer: Answer): ServerOptions["page"] =>
  (address, asked) => {
    const { vite, config } = project;
    const pages = [...pagesOf(root, config), { path: "/_dev" }];
    const { name, languages, translated } = config;
    const { path: plain } = splitPath(address, languages);
    const page = pages.find((one) => match(one.path, plain));
    const found = page?.path;
    // Until there is a first page, the window stands there.
    const path = found ?? (plain === "/" ? "/_dev" : wantsPage(asked) && "/not-found");
    if (!path) return undefined;
    const paper = { name, languages, translated, path, script: `/@id/__x00__${CLIENT}`, answer };
    return async () => {
      const { html, missing } = await draw(asked, { ...paper, draw: () => drawIn(vite) });
      const { file = "", at = "" } = { ...page } as Partial<PageFile>;
      const around = config.parts.filter((part) => ["", at].includes(part.at));
      const styles = await stylesOf(vite, root, [...around.map((one) => frameOf(root, one)), file]);
      const whole = await vite.transformIndexHtml(address, html);
      return { html: whole.replace("</head>", () => `${styles}</head>`), missing };
    };
  };
/** The styles these files import, the ones others build on first. Vite only brings them with the script, and until then the page would stand there bare. By their id it finds them again. */
async function stylesOf(vite: ViteDevServer, root: string, files: (string | undefined)[]) {
  const seen = new Set<EnvironmentModuleNode>();
  const styles: string[] = [];
  const read = async (one: EnvironmentModuleNode): Promise<void> => {
    if (seen.has(one)) return;
    seen.add(one);
    for (const next of one.importedModules) await read(next);
    if (!one.id || !isCSSRequest(one.id) || one.id.includes("?")) return;
    const css = await vite.environments.client.transformRequest(`${one.url}?direct`);
    styles.push(
      `<style data-vite-dev-id="${one.id}">${css?.code.replaceAll("</", "<\\/")}</style>`,
    );
  };
  for (const file of files)
    for (const one of drawing(vite).moduleGraph.getModulesByFile(join(root, file ?? "")) ?? [])
      await read(one);
  return styles.join("");
}
const drawIn = async (vite: ViteDevServer): Promise<Draw> =>
  (await drawing(vite).runner.import(PAGES)).draw;
const drawing = ({ environments }: ViteDevServer) =>
  environments["pages"] as RunnableDevEnvironment;

/** Lets `sawhorse chat` in another terminal find this program: only one can have the data open. */
function writeAddress(root: string, url: string): () => void {
  const sign = join(root, ADDRESS_FILE);
  mkdirSync(join(root, ".sawhorse"), { recursive: true });
  writeFileSync(sign, url);
  return () => rmSync(sign, { force: true });
}

/** What the window shows of a project. */
const toShow = (root: string, { config, things, trouble }: Project, all: Assembled["things"]) => ({
  name: config.name,
  things: all.map((thing) => ({ ...thing, shown: shownOf(thing as Thing) })),
  notes: notesOn(things, config),
  trouble,
  pages: pagesOf(root, config).map(({ path }) => path),
});
const machineFor = (
  root: string,
  { keep, timeZone }: FullConfig,
  things: () => Assembled["things"],
) =>
  createMachine({
    database: databaseOf(root, true)!,
    keep,
    zone: timeZone,
    say: brokeInDev,
    find: (name) => (name === FREE.name ? FREE : doable(things(), name)),
  });

/** Runs all of it in one program: the pages, the API, the window, and the work in the background. */
export async function dev(
  root: string,
  { port: asked, quiet = false }: { port?: number; quiet?: boolean } = {},
): Promise<{ url: string; close: () => Promise<void> }> {
  const http = createHttp();
  const project = await watch(root, http);
  const { vite, config } = project;
  let all: Assembled;
  const machine = await machineFor(root, config, () => all.things);
  const { mails, show, take, ...people } = peopleInDev(machine);
  project.apply = async ({ config: read, things }) => {
    const now = { ...read, port };
    const paths = () => pagesOf(root, now).map(({ path }) => path);
    const next = await withAddOns(machine, now, things, await take(now), { paths, show });
    await next.apply();
    serveJoined(next.before, root, now);
    addWorkshop(next.before, { root, machine, vite, mails, ...people, whole: () => all });
    next.before.all("*", ({ req, env }) => app.fetch(req.raw, env));
    all = next;
  };
  const app = createServer({
    machine,
    mcp: answerMcp,
    say: (request) => sayIn(project.config.languages)(request),
    ...people,
    dev: true,
    project: () => ({ ...toShow(root, project, all.things), mails }),
    page: pageOf(root, project, (request) => all.before.fetch(request)),
  });
  const whole = getRequestListener((...of) => begun.then(() => all.before.fetch(...of)));
  hear(http, vite, whole);
  // Add-ons hear where the project stands, and that is known once it listens.
  const port = await listenOn(http, asked ?? config.port);
  const url = `http://localhost:${port}`;
  const begun = project.apply(project);
  await begun;
  machine.work();
  const takeSign = writeAddress(root, url);
  if (!quiet) greet(url, project);
  return {
    url,
    close: async () => {
      takeSign();
      http.close().closeAllConnections();
      await vite.close();
      await machine.close();
      await all.end();
    },
  };
}

/** Vite answers for scripts and styles. The rest goes to the project. */
const hear = (http: Server, vite: ViteDevServer, answer: RequestListener): Server =>
  http.on("request", (request, response) =>
    vite.middlewares(request, response, () => void answer(request, response)),
  );

function greet(url: string, { config, things }: Project): void {
  const ready = dim(`ready in ${Math.round(performance.now())} ms`);
  console.log(`\n  ${bold(config.name)}  ${ready}\n\n  page    ${url}\n  window  ${url}/_dev\n`);
  // With a stand-in and the mails in the window nothing of this stops anybody today.
  if (notesOn(things, config).length > 0)
    console.log(dim("  Before it goes live: pnpm sawhorse doctor\n"));
}

/** The next free port: somebody who runs two projects shouldn't have to think about it. */
const listenOn = (http: Server, port: number): Promise<number> =>
  new Promise((go, no) => {
    http.once("error", (error: NodeJS.ErrnoException) =>
      error.code === "EADDRINUSE" ? go(listenOn(http, port + 1)) : no(error),
    );
    http.listen(port, "127.0.0.1", () => go((http.address() as AddressInfo).port));
  });
