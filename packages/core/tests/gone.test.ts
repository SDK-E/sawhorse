import { mkdtempSync, rmSync } from "node:fs";
import { connect, createServer, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { action, createMachine, sql, type Machine } from "../src/index.ts";
import { startPostgres } from "./postgres.ts";

let database: Awaited<ReturnType<typeof startPostgres>>;
let road: ReturnType<typeof roadTo>;
const machines: Machine[] = [];
beforeAll(async () => {
  database = await startPostgres();
  road = roadTo(database.url);
}, 60_000);
afterAll(async () => {
  await Promise.all(machines.map((one) => one.close()));
  road.close();
  await database.stop();
});

/** A way to the database that can be cut and opened again. */
function roadTo(url: string) {
  const real = join(new URL(url).searchParams.get("host")!, ".s.PGSQL.5432");
  const folder = mkdtempSync(join(tmpdir(), "road-"));
  const through = new Set<Socket>();
  let isOpen = true;
  const server = createServer((here) => {
    if (!isOpen) return here.destroy();
    const there = connect(real);
    for (const [one, other] of [
      [here, there],
      [there, here],
    ] as const) {
      through.add(one.on("error", () => {}).on("close", () => other.destroy()));
      one.pipe(other);
    }
  }).listen(join(folder, ".s.PGSQL.5432"));
  return {
    url: `postgres://postgres@localhost/postgres?host=${encodeURIComponent(folder)}`,
    cut: () => {
      isOpen = false;
      for (const one of through) one.destroy();
    },
    mend: () => (isOpen = true),
    close: () => {
      server.close();
      rmSync(folder, { recursive: true, force: true });
    },
  };
}

/** A machine whose one action waits, writes its name down, and gives it back. */
async function machineOf(name: string, url: string, wait: () => Promise<void>) {
  const hold = action({
    name: "hold",
    execute: async () => {
      begun.push(name);
      await wait();
      await sql("insert into said (owner, text) values (current_setting('app.who'), $1)", [name]);
      ended.push(name);
      return name;
    },
  });
  const machine = await createMachine({ database: url, find: () => hold });
  machines.push(machine);
  return { machine, hold };
}
const begun: string[] = [];
const ended: string[] = [];

test("a program that was cut off is replaced soon, and what it says when it comes back counts for nothing", async () => {
  const { promise: asleep, resolve: wake } = Promise.withResolvers<void>();
  const { machine: far, hold } = await machineOf("far", road.url, () => asleep);
  await far.rows("create table said (id int generated always as identity, owner text, text text)");
  await far.rows("select sawhorse.guard('said')");
  far.work();
  const { id } = await far.start(hold, null, { who: "ana" });
  await expect.poll(() => begun).toEqual(["far"]);
  const { machine: near } = await machineOf("near", database.url, async () => {});
  near.work();

  road.cut();
  const cut = Date.now();
  expect((await near.settled(id)).output).toBe("near");
  expect(Date.now() - cut).toBeLessThan(6000); // its patience alone is five minutes
  road.mend();
  await expect.poll(() => far.rows("select 1").catch(() => []), { timeout: 5000 }).toHaveLength(1);
  wake();
  await expect.poll(() => ended).toEqual(["near", "far"]);
  await new Promise((go) => setTimeout(go, 300));
  expect(await near.rows("select text from said")).toEqual([{ text: "near" }]);
  expect(await near.get(id)).toMatchObject({ output: "near", status: "done", turn: 2 });
}, 30_000);

test("a program that is only silent keeps its work while its connection stands", async () => {
  const silent = new pg.Client({ connectionString: database.url });
  await silent.connect();
  const me = "00000000-0000-4000-8000-000000000001";
  await silent.query("select pg_advisory_lock_shared(hashtextextended($1, 0))", [me]);
  await silent.query("insert into sawhorse.worker values ($1, now() - interval '6 seconds')", [me]);
  const known = () => machines[1]!.rows("select from sawhorse.worker where id = $1", [me]);
  await new Promise((go) => setTimeout(go, 1500));
  expect(await known()).toHaveLength(1);
  await silent.end();
  await expect.poll(known, { timeout: 3000 }).toHaveLength(0);
}, 10_000);

test("a call whose connection broke begins again, and doesn't fail for it", async () => {
  let times = 0;
  const cutting = action({
    name: "cutting",
    execute: async () => {
      times += 1;
      const [mine] = await sql<{ pid: number }>("select pg_backend_pid() as pid");
      if (times === 1) await machine.rows("select pg_terminate_backend($1)", [mine!.pid]);
      await sql("select 1");
      return times;
    },
  });
  const machine: Machine = await createMachine({ database: database.url, find: () => cutting });
  await Promise.all(machines.splice(0).map((one) => one.close()));
  machines.push(machine);
  machine.work();
  const { id } = await machine.start(cutting, null, { who: null });
  expect(await machine.settled(id)).toMatchObject({ status: "done", output: 2 });
}, 10_000);
