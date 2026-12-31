import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { build, send } from "./house.ts";
import { startPostgres } from "./postgres.ts";

const KILLS = Number(process.env["KILLS"] ?? 4);
const hash = (content: Uint8Array) => createHash("sha256").update(content).digest("hex");

/** The program that takes the files, begun again each time it is killed. */
async function restless(database: string, place: string) {
  const state = { url: "", kills: 0, over: false };
  const start = async (): Promise<void> => {
    const env = {
      ...process.env,
      DATABASE: database,
      PLACE: place,
      PORT: new URL(state.url || "http://x:0").port,
    };
    const child = spawn(process.execPath, [join(import.meta.dirname, "worker.ts")], {
      env,
      stdio: ["ignore", "pipe", "inherit"],
    });
    child.once("exit", () => state.over || void start());
    await new Promise<void>((ready) =>
      child.stdout.once("data", (said: Buffer) => {
        state.url = said.toString().trim();
        ready();
      }),
    );
    const isLast = state.kills >= KILLS;
    if (isLast)
      return void Object.assign(state, {
        stop: () => ((state.over = true), child.kill("SIGKILL")),
      });
    setTimeout(
      () => {
        state.kills++;
        child.kill("SIGKILL");
      },
      150 + Math.random() * 2500,
    );
  };
  await start();
  return state as typeof state & { stop?: () => void };
}

test(`${KILLS} kills while files arrive: each arrives whole, and what is told as there is there`, async () => {
  const database = await startPostgres();
  const place = mkdtempSync(join(tmpdir(), "kills-"));
  const house = await build({ place }, { database: database.url, works: false });
  const program = await restless(database.url, place);
  const sent = new Map<string, string>();
  const one = async (): Promise<void> => {
    const content = randomBytes(2_000_000);
    const id = await send(
      program.url,
      "ana",
      content,
      { filename: "r" },
      { retry: true, chunkSize: 300_000 },
    );
    sent.set(id, hash(content));
  };
  while (program.kills < KILLS) await Promise.all(Array.from({ length: 6 }, one));
  await one();
  for (const [id, is] of sent) {
    const got = await fetch(`${program.url}/${id}`, { headers: { "x-who": "ana" } });
    expect([id, got.status, hash(await got.bytes())]).toEqual([id, 200, is]);
  }
  console.log(`${program.kills} kills, ${sent.size} files whole`);
  program.stop?.();
  await house.close();
  await database.stop();
}, 120_000);
