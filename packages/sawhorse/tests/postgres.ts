import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import {
  chownSync,
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statfsSync,
  symlinkSync,
} from "node:fs";
import { basename, join } from "node:path";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";

/** PostgreSQL refuses to run as the machine's owner, so a test that is one becomes nobody. */
const NOBODY = process.getuid?.() === 0 ? { uid: 65534, gid: 65534 } : {};
const HOME = join(tmpdir(), "sawhorse-pg18");

/** The programs, once, where any account may read them. */
function programs(): string {
  const from = join(
    createRequire(import.meta.url).resolve("@embedded-postgres/linux-x64"),
    "../../native",
  );
  if (existsSync(join(HOME, "ready"))) return HOME;
  const making = mkdtempSync(`${HOME}-`);
  cpSync(from, making, { recursive: true });
  const links = JSON.parse(readFileSync(join(from, "pg-symlinks.json"), "utf8")) as {
    source: string;
    target: string;
  }[];
  for (const { source, target } of links) {
    const at = join(making, target.replace(/^native\//, ""));
    if (!existsSync(at)) symlinkSync(basename(source), at);
  }
  execFileSync("sh", [
    "-c",
    `chmod -R a+rX "$0" && chmod -R a+x "$0/bin" && touch "$0/ready"`,
    making,
  ]);
  execFileSync("sh", ["-c", `mv -T "$0" "$1" 2>/dev/null || rm -rf "$0"`, making, HOME]);
  return HOME;
}

/** In a container the memory disk is often far too small for a database. */
const roomy = (place: string): boolean => {
  if (!existsSync(place)) return false;
  const { bavail, bsize } = statfsSync(place);
  return bavail * bsize > 2 ** 31;
};

/**
 * A PostgreSQL 18 of its own, in memory where there is some. It is reached by a file in its own folder: a
 * free port can be taken by another test before the database stands on it.
 */
export async function startPostgres(): Promise<{ url: string; stop: () => Promise<void> }> {
  const home = programs();
  const data = mkdtempSync(join(roomy("/dev/shm") ? "/dev/shm" : tmpdir(), "whole-pg-"));
  if (NOBODY.uid) chownSync(data, NOBODY.uid, NOBODY.gid);
  const env = { ...process.env, LD_LIBRARY_PATH: join(home, "lib") };
  const as = { ...NOBODY, env, cwd: "/" };
  const init = [
    "-D",
    data,
    "-U",
    "postgres",
    "-A",
    "trust",
    "--no-sync",
    "-E",
    "UTF8",
    "--locale=C.UTF-8",
  ];
  execFileSync(join(home, "bin/initdb"), init, { ...as, stdio: "pipe" });
  const set = [
    "fsync=off",
    "dynamic_shared_memory_type=mmap",
    "max_connections=200",
    "listen_addresses=",
    "shared_buffers=256MB",
  ];
  const run = ["-D", data, "-k", data, ...set.flatMap((one) => ["-c", one])];
  const server = spawn(join(home, "bin/postgres"), run, {
    ...as,
    stdio: ["ignore", "ignore", "pipe"],
  });
  await ready(server);
  return {
    url: `postgres://postgres@localhost/postgres?host=${encodeURIComponent(data)}`,
    stop: () =>
      new Promise((stopped) => {
        server.on("exit", () => {
          rmSync(data, { recursive: true, force: true });
          stopped();
        });
        server.kill("SIGINT");
      }),
  };
}

const ready = (server: ChildProcess) =>
  new Promise<void>((is, not) => {
    let said = "";
    server.stderr?.on("data", (piece: Buffer) => {
      said += piece.toString();
      if (said.includes("ready to accept connections")) is();
    });
    server.on("exit", () => not(new Error(said)));
  });
