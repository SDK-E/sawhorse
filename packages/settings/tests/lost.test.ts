import { spawn, type ChildProcess } from "node:child_process";
import { join } from "node:path";
import { field } from "sawhorse";
import { afterAll, beforeAll, expect, test } from "vitest";
import { setting } from "../src/index.ts";
import { build, until } from "./house.ts";
import { startPostgres } from "./postgres.ts";

const seats = setting(field.number().default(0), { by: ["person"] });
const now = () => seats.get({ who: null });
let postgres: Awaited<ReturnType<typeof startPostgres>>;
let house: Awaited<ReturnType<typeof build>>;
const programs: ChildProcess[] = [];
beforeAll(async () => {
  postgres = await startPostgres();
  house = await build({ seats }, { database: postgres.url });
}, 60_000);
afterAll(async () => {
  for (const one of programs) one.kill("SIGKILL");
  await house.machine.close();
  await postgres.stop();
});

/** Another program of the same project, and all it said. */
function program(write = "") {
  const said: string[] = [];
  const child = spawn(process.execPath, [
    join(import.meta.dirname, "program.ts"),
    postgres.url,
    write,
  ]);
  child.stdout.on("data", (text) => said.push(...`${text}`.trim().split("\n")));
  child.stderr.on("data", (text) => said.push(`trouble ${text}`));
  programs.push(child);
  const last = (word: string) =>
    Number(said.findLast((line) => line.startsWith(word))?.split(" ")[1] ?? -1);
  return { child, said, last };
}

test("a program that is killed while it changes things loses nothing it promised", async () => {
  const other = program();
  await until(() => other.last("sees") >= 0, 20_000);
  for (const begin of [1, 1001, 2001]) {
    const writer = program(`${begin}`);
    await until(() => writer.last("changed") > begin + 5, 20_000);
    writer.child.kill("SIGKILL");
    await until(() => writer.child.signalCode, 5000);
    const promised = writer.last("changed");
    const text = "select value::int as n from setting_change where value::int >= $1 order by 1";
    // What it had only asked for is finished by the others, once.
    await until(async () => {
      const [open] = await house.machine.rows<{ n: number }>(
        "select count(*)::int as n from sawhorse.every_call where status not in ('done', 'failed')",
      );
      return open!.n === 0;
    }, 20_000);
    const kept = (await house.machine.rows<{ n: number }>(text, [begin])).map(({ n }) => n);
    expect(kept.length).toBeGreaterThanOrEqual(promised - begin + 1);
    expect(kept).toEqual(kept.map((_, at) => begin + at));
    const newest = kept.at(-1)!;
    await until(() => now() === newest && other.last("sees") === newest, 2000);
  }
}, 90_000);

test("without the database the last values stay, and what changed meanwhile is heard", async () => {
  await house.set("seats", 7);
  await until(() => now() === 7);
  const cut =
    "select pg_terminate_backend(pid) from pg_stat_activity where pid <> pg_backend_pid()";
  await house.machine.rows(cut).catch(() => {});
  expect(now()).toBe(7);
  const writer = program("5001");
  await until(() => writer.last("changed") > 5001, 20_000);
  writer.child.kill("SIGKILL");
  await until(() => now() >= writer.last("changed"), 5000);
}, 60_000);
