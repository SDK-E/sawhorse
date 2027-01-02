// The program inside the walls: it has no keys, no network, and can read nothing but its own packages.
import { basename } from "node:path";
import { Bash } from "just-bash";
import type { Asked, Given } from "./room.ts";

const HOME = "/work";
const [megabytes = 1024, seconds = 30] = process.argv.slice(2).map(Number);
const MB = 1_000_000;
/** So much of what was printed goes back. A model that reads more only pays more. */
const LETTERS = 20_000;
const COUNTS = [
  "maxCommandCount",
  "maxLoopIterations",
  "maxAwkIterations",
  "maxSedIterations",
  "maxJqIterations",
  "maxWorkUnits",
  "maxArrayElements",
];
const TIMES = ["maxExecutionTimeMs", "maxPythonTimeoutMs", "maxJsTimeoutMs", "maxSqliteTimeoutMs"];

const bash = new Bash({
  cwd: HOME,
  python: true,
  javascript: true,
  // Time and memory are the walls. A count of steps would only end honest work.
  executionLimits: {
    ...Object.fromEntries(COUNTS.map((name) => [name, 100_000_000])),
    ...Object.fromEntries(TIMES.map((name) => [name, seconds * 1000])),
  },
});
await bash.fs.mkdir(HOME, { recursive: true });

// Python and SQLite run in threads beside this one, so it always gets to look.
setInterval(() => {
  if (process.memoryUsage.rss() > megabytes * MB) process.exit(OVER);
}, 100).unref();
/** How it ends when it took more memory than it may. */
const OVER = 77;

const short = (text: string): string =>
  text.length <= LETTERS
    ? text
    : `${text.slice(0, LETTERS / 2)}\n… ${text.length - LETTERS} letters left out …\n${text.slice(-LETTERS / 2)}`;
const at = (name: string) => (name.startsWith("/") ? name : `${HOME}/${name}`);

async function run({ command, files = {}, keep = [] }: Asked): Promise<Given> {
  for (const [name, content] of Object.entries(files)) await bash.fs.writeFile(at(name), content);
  const { stdout, stderr, exitCode } = await bash.exec(command);
  const kept: Record<string, Uint8Array> = {};
  const missing: string[] = [];
  for (const name of keep) {
    if (await bash.fs.exists(at(name)))
      kept[basename(name)] = await bash.fs.readFileBuffer(at(name));
    else missing.push(`${name} isn't there, so it wasn't kept.`);
  }
  const errors = [short(stderr).trimEnd(), ...missing].filter(Boolean).join("\n");
  return { output: short(stdout), errors, code: exitCode, files: kept };
}

process.on("message", (asked: Asked) => {
  run(asked).then(
    (given) => process.send!(given),
    (error: unknown) =>
      process.send!({ output: "", errors: String(error), code: 1, files: {} } satisfies Given),
  );
});
