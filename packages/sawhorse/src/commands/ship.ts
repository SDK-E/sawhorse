import { spawn } from "node:child_process";
import { lookup } from "node:dns/promises";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { parseEnv } from "node:util";
import { SawhorseError } from "@sdk-e/sawhorse-core";
import { composeOf, DOOR, SCRIPT, siteOf, type Live } from "../develop/server.ts";
import { loadOnce } from "../load.ts";
import { envFile, missingBefore, notesOn } from "../project.ts";
import { bold, dim, problemLines, YES } from "../terminal.ts";
import { build } from "./build.ts";

const LIVE = ".env.live";

const read = (file: string) => (existsSync(file) ? parseEnv(readFileSync(file, "utf8")) : {});

function where(root: string) {
  const { SERVER, APP_URL, PORT, ...settings } = read(join(root, LIVE)) as Record<string, string>;
  if (SERVER && APP_URL) return { SERVER, APP_URL, PORT, settings };
  throw new SawhorseError("not_configured", `${LIVE} needs SERVER=root@… and APP_URL=https://….`);
}

/** The name of its folder there: of "Music room", `music-room`. Docker takes no name that ends with a line, or is empty. */
export const slugOf = (root: string, name: string): string =>
  [name, basename(root), "project"]
    .map((one) =>
      one
        .toLowerCase()
        .match(/[a-z\d]+/g)
        ?.join("-"),
    )
    .find(Boolean)!;

/** Has the live project say what it does, or do one thing. */
export async function askLive(root: string, words: string[]): Promise<number> {
  const { SERVER } = where(root);
  const { config } = await loadOnce(root);
  const said = words.map((word) => `'${word.replaceAll("'", `'\\''`)}'`).join(" ");
  return over(SERVER, `docker exec ${slugOf(root, config.name)} node server.js live ${said}`);
}

/** Puts the project on a server of yours, or its newest version in place of the one there. */
export async function ship(
  root: string,
  [server, address]: string[],
  { back, yes }: { back?: boolean; yes?: boolean },
): Promise<number> {
  const began = performance.now();
  if (server || !existsSync(join(root, LIVE))) begin(root, server, address);
  const { SERVER, APP_URL, PORT, settings } = where(root);
  envFile.name = LIVE;
  const { things, config } = await loadOnce(root);
  const name = slugOf(root, config.name);
  const there = `sawhorse/${name}`;
  if (back) return tell(await over(SERVER, `sh ${there}/up.sh back`), APP_URL, began);
  const missing = await missingBefore(root, things, config);
  for (const line of missing) console.log(problemLines(line));
  if (missing.length > 0) return 1;
  for (const line of notesOn(things, config)) console.log(dim(`  ${line}`));

  const since = new Date().toISOString();
  await build(root);
  console.log(`  ${YES} Built`);
  const place = config.files?.place;
  const folder = pack(root, {
    name,
    address: APP_URL.replace(/\/$/, ""),
    port: PORT,
    settings,
    files: typeof place === "string" ? place : undefined,
  });
  const version = new Date().toISOString().replace(/\D/g, "").slice(0, 14);
  const code = await over(
    SERVER,
    `mkdir -p ${there} && rm -rf ${there}/dist && tar -xzf - -C ${there} && sh ${there}/up.sh ${version}${yes ? " yes" : ""}`,
    ["-czf", "-", "-C", root, "dist", "-C", folder, "."],
  );
  rmSync(folder, { recursive: true });
  return tell(code, APP_URL, began, since);
}

/** What a project wants otherwise on its server, in Docker's own words. */
const OWN = "compose.override.yaml";
/** Writes the files that go to the server beside the project. Gives their folder. */
function pack(root: string, live: Live): string {
  const folder = join(root, ".sawhorse/ship");
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(join(folder, live.files ? "files" : ""), { recursive: true });
  const all = {
    "compose.yaml": composeOf(live),
    // Docker reads it after ours. Without one, an earlier one of theirs is emptied.
    [OWN]: existsSync(join(root, OWN)) ? readFileSync(join(root, OWN), "utf8") : "{}\n",
    "up.sh": SCRIPT,
    ...(!live.port && { site: siteOf(live), "door.json": DOOR }),
  };
  for (const [file, text] of Object.entries(all))
    writeFileSync(join(folder, file), text, { mode: 0o600 });
  return folder;
}

/** Writes the settings of the live project, starting from those in `.env`. The file stays out of the repository. */
function begin(root: string, SERVER = "", address = ""): void {
  const file = join(root, LIVE);
  const { DATABASE_URL: _, PORT: __, ...own } = read(join(root, ".env"));
  const url = address && (address.includes("://") ? address : `https://${address}`);
  const all = { ...own, ...read(file), SERVER, ...(url && { APP_URL: url }) };
  const lines = Object.entries(all).map(([key, value]) =>
    /[\s#"]/.test(value!) ? `${key}='${value}'\n` : `${key}=${value}\n`,
  );
  writeFileSync(file, lines.join(""), { mode: 0o600 });
  const ignored = join(root, ".gitignore");
  const said = existsSync(ignored) ? readFileSync(ignored, "utf8") : "";
  if (!/^\.env(\*|\.live)$/m.test(said)) writeFileSync(ignored, `${said.trimEnd()}\n${LIVE}\n`);
  if (!SERVER || !url)
    throw new SawhorseError(
      "invalid_input",
      "Say where to: sawhorse ship root@203.0.113.7 shop.example. That is a server with Docker you can reach with ssh, and a name that leads to it.",
    );
  console.log(`  ${YES} ${LIVE} ${dim("has the settings of the live project")}`);
}

/** Runs a command on the server, with a packed folder as its input. */
async function over(server: string, command: string, packed?: string[]): Promise<number> {
  const ssh = spawn("ssh", ["-o", "ConnectTimeout=10", server, command], {
    stdio: [packed ? "pipe" : "inherit", "inherit", "inherit"],
  });
  if (packed) {
    // On a Mac tar would add files of its own.
    const tar = spawn("tar", packed, { env: { ...process.env, COPYFILE_DISABLE: "1" } });
    tar.stdout.pipe(ssh.stdin!).on("error", () => {});
  }
  const code = await new Promise<number>((go) => {
    ssh.on("error", () => go(127)).on("close", (ended) => go(ended ?? 1));
  });
  if (code === 127) throw new SawhorseError("not_configured", "ssh is missing on this computer.");
  if (code === 255)
    throw new SawhorseError("provider_unavailable", `${server} isn't reached. Try: ssh ${server}`);
  return code;
}

/** Asks the live address until the new version answers. */
async function tell(code: number, address: string, began: number, since = ""): Promise<number> {
  if (code !== 0) return code;
  console.log(`  ${YES} Running`);
  for (let i = 0; i < 20; i++) {
    // Another program may still answer there: the one built just now says when it was.
    const well = await fetch(`${address}/healthz`).then(
      async (it) => it.ok && !((await it.json()).built < since),
      () => false,
    );
    if (well) {
      const took = dim(`${Math.round((performance.now() - began) / 1000)} s`);
      console.log(`\n  ${bold(address)}  ${took}\n`);
      return 0;
    }
    await wait(1000);
  }
  const { hostname } = new URL(address);
  const at = await lookup(hostname).then(
    ({ address: ip }) => `leads to ${ip}`,
    () => "leads nowhere yet",
  );
  console.log(
    `\n  It runs, but ${address} doesn't lead to it yet. The name ${at}. If that isn't your server, change it where you bought the name; the certificate comes by itself then. If it is, open the ports 80 and 443 there.\n`,
  );
  return 1;
}
