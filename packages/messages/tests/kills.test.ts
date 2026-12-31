import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { expect, test } from "vitest";
import type { Mail } from "../src/index.ts";
import { company, until } from "./house.ts";
import { startPostgres } from "./postgres.ts";
import { MANY, program, tellMany } from "./worker.ts";

const KILLS = Number(process.env["KILLS"] ?? 4);

test("programs are killed while they send: everybody is told, and a repeat has the same key", async () => {
  const database = await startPostgres();
  const outside = await company();
  const house = await program(database.url, outside.url, false);
  const begin = (): ChildProcess =>
    spawn(
      process.execPath,
      [new URL("worker.ts", import.meta.url).pathname, database.url, outside.url],
      { stdio: "inherit" },
    );
  let programs = [begin(), begin()];
  await house.machine.start(tellMany, null, { who: null });
  const got = (path: string) =>
    outside.heard
      .filter((one) => one.path === path)
      .map(({ body }) => JSON.parse(body.toString()) as { subject: string; key?: string });
  const mails = () => got("/mail") as Mail[];
  const letters = () => got("/letter");
  const begun = () => outside.heard.length;
  const isAllSaid = () => mails().length + letters().length >= 2 * MANY;
  for (let i = 0; i < KILLS; i++) {
    const before = begun();
    // What a killed program held is given to another after ten seconds: twice in a row is twenty.
    await until(() => begun() > before + 2 || isAllSaid(), 60_000);
    const [old, ...rest] = programs;
    old!.kill("SIGKILL");
    programs = [...rest, begin()];
  }
  await until(() => new Set(mails().map((one) => one.subject)).size === MANY, 60_000);
  await until(() => new Set(letters().map((one) => one.subject)).size === MANY, 60_000);
  expect(new Set(mails().map((one) => one.headers!["Message-ID"])).size).toBe(MANY);
  expect(new Set(letters().map((one) => one.key)).size).toBe(MANY);
  console.log(
    `${KILLS} kills: ${mails().length - MANY} mails and ${letters().length - MANY} letters sent twice, of ${MANY} each`,
  );
  for (const one of programs) {
    one.kill("SIGKILL");
    await once(one, "exit");
  }
  await house.close();
  outside.close();
  await database.stop();
}, 300_000);
