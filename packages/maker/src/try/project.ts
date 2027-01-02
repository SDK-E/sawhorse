import { spawn, type ChildProcess } from "node:child_process";
import { appendFileSync, cpSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type AddressInfo } from "node:net";
import { join } from "node:path";
import { makerFolder, packageName } from "../identity.ts";
import { Problem, attemptBeside, run } from "../shell.ts";
import { chromeHere } from "./browser.ts";

/** What everybody begins with. Each is opened before a version goes out. */
export const STARTERS = ["web", "site", "agent", "api"];
/** Projects that lie here, each with what no starter has. */
export const TRIALS = ["club", "recipes", "race"];

/** The add-ons a trial project has. */
export const addOnsOf = (name: string): Record<string, string> =>
  JSON.parse(readFileSync(join(makerFolder, "trials", name, "add-ons.json"), "utf8"));

/** The packed version that is tried, and where a stranger would find it. */
export interface Packed {
  part: string;
  file: string;
}

/** A folder that holds the framework as it was packed, for the command that makes projects. */
export function frameworkIn(folder: string, packed: Packed, registry: string): string {
  const spec =
    packed.part === "sawhorse" ? `file:${packed.file}` : `npm:${packageName("sawhorse")}`;
  writeFileSync(join(folder, ".npmrc"), registry);
  writeFileSync(join(folder, "package.json"), JSON.stringify({ private: true }));
  writeFileSync(join(folder, "pnpm-workspace.yaml"), AT_ONCE);
  run(folder, "pnpm", "add", "--ignore-scripts", `sawhorse@${spec}`);
  return join(folder, "node_modules/sawhorse/dist/cli.js");
}
const AT_ONCE = `minimumReleaseAgeExclude:\n  - "${packageName("*")}"\n`;

/** Makes one project the way a stranger does, with the packed version in the place of the published one where there is one. */
export async function makeProject(
  cli: string,
  name: string,
  packed?: Packed,
  called = name,
): Promise<string> {
  const top = join(cli, "../../../..");
  const folder = join(top, called);
  const trial = join(makerFolder, "trials", name);
  const template = existsSync(trial) ? "empty" : name;
  must(
    name,
    await attemptBeside(
      top,
      process.execPath,
      cli,
      "new",
      called,
      "--template",
      template,
      "--no-install",
    ),
  );
  cpSync(join(top, ".npmrc"), join(folder, ".npmrc"));
  const file = join(folder, "package.json");
  const manifest = JSON.parse(readFileSync(file, "utf8")) as {
    dependencies: Record<string, string>;
  };
  if (existsSync(trial)) {
    cpSync(trial, folder, { recursive: true });
    Object.assign(manifest.dependencies, addOnsOf(name));
  }
  if (packed?.part === "sawhorse") manifest.dependencies["sawhorse"] = `file:${packed.file}`;
  else if (packed) replaced(folder, packed);
  writeFileSync(file, JSON.stringify(manifest, null, 2));
  must(name, await attemptBeside(folder, "pnpm", "install", "--no-frozen-lockfile"));
  return folder;
}

const replaced = (folder: string, { part, file }: Packed): void =>
  appendFileSync(
    join(folder, "pnpm-workspace.yaml"),
    `overrides:\n  "${packageName(part)}": "file:${file}"\n`,
  );

/** Stops with what a program said, under the name of the project it was for. */
export function must(name: string, { ok, output }: { ok: boolean; output: string }): void {
  if (!ok) throw new Problem(`${name}: ${output}`);
}

/** A project that runs, and all it has said so far. */
export interface Running {
  at: string;
  pid: number;
  said: () => string;
  /** False once it ended by itself. */
  lives: () => boolean;
  stop: () => Promise<void>;
}

/** Node tidies up when it likes, and some faults only show then. Here it does so every few seconds. */
const TIDY = "data:text/javascript,setInterval(globalThis.gc,3000).unref()";

/** Starts a project, in development or as it goes live, and waits until it answers. */
export async function start(folder: string, how: "dev" | "start"): Promise<Running> {
  const port = await freePort();
  const at = `http://localhost:${port}`;
  const live = {
    DATABASE_URL: `file:${join(folder, ".live")}`,
    APP_SECRET: "x".repeat(40),
    ANTHROPIC_API_KEY: "none",
    // Nobody listens there: whoever measures has to live with that, and not keep it all.
    OTEL_EXPORTER_OTLP_ENDPOINT: "http://127.0.0.1:9",
  };
  const clean = how === "start" ? ["--expose-gc", "--import", TIDY] : [];
  const program = spawn(process.execPath, [...clean, "node_modules/sawhorse/dist/cli.js", how], {
    cwd: folder,
    env: {
      ...process.env,
      PORT: String(port),
      APP_URL: at,
      CHROME: chromeHere(),
      CI: "",
      ...(how === "start" && live),
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let words = "";
  for (const from of [program.stdout, program.stderr]) from.on("data", (piece) => (words += piece));
  const stop = () => stopped(program);
  const lives = () => program.exitCode === null && program.signalCode === null;
  for (let wait = 0; wait < 240; wait++) {
    if (program.exitCode !== null) break;
    if (
      await fetch(at).then(
        () => true,
        () => false,
      )
    )
      return { at, pid: program.pid as number, said: () => words, lives, stop };
    await new Promise((done) => setTimeout(done, 250));
  }
  await stop();
  throw new Problem(`it does not ${how}:\n${words}`);
}

async function stopped(program: ChildProcess): Promise<void> {
  if (program.exitCode !== null || program.signalCode !== null) return;
  const gone = new Promise((done) => program.once("exit", done));
  program.kill("SIGTERM");
  const late = setTimeout(() => program.kill("SIGKILL"), 5000);
  await gone;
  clearTimeout(late);
}

const freePort = (): Promise<number> =>
  new Promise((done) => {
    const server = createServer().listen(0, () => {
      const { port } = server.address() as AddressInfo;
      server.close(() => done(port));
    });
  });

export const remove = (folder: string): void => rmSync(folder, { recursive: true, force: true });
