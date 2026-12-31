import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { expect, test } from "vitest";
import { company, fromSlack, slackMessage, slackSays, until } from "./house.ts";
import { startPostgres } from "./postgres.ts";
import { program } from "./worker.ts";

const KILLS = Number(process.env["KILLS"] ?? 2);
const MANY = 60;

test("programs are killed while they answer: everybody gets an answer", async () => {
  const database = await startPostgres();
  const outside = await company(slackSays);
  const house = await program(database.url, outside.url, false);
  const worker = new URL("worker.ts", import.meta.url).pathname;
  const begin = (): ChildProcess =>
    spawn(process.execPath, [worker, database.url, outside.url], { stdio: "inherit" });
  let programs = [begin(), begin()];
  for (let i = 0; i < MANY; i++) await house.hear(fromSlack(slackMessage("U1", `word-${i}.`)));
  const posts = () =>
    outside.heard
      .filter(({ path }) => path.includes("postMessage"))
      .map(({ body }) => /word-\d+\./.exec(body.toString())![0]);
  for (let i = 0; i < KILLS; i++) {
    const before = outside.heard.length;
    // What a killed program held is given to another after ten seconds: twice in a row is twenty.
    await until(() => outside.heard.length > before + 2 || posts().length >= MANY, 60_000);
    const [old, ...rest] = programs;
    old!.kill("SIGKILL");
    programs = [...rest, begin()];
  }
  await until(() => new Set(posts()).size === MANY, 60_000);
  expect(posts().length - MANY).toBeLessThanOrEqual(KILLS * 10);
  for (const one of programs) {
    one.kill("SIGKILL");
    await once(one, "exit");
  }
  await house.close();
  outside.close();
  await database.stop();
}, 300_000);
