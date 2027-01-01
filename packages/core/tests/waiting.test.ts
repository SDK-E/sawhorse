import pg from "pg";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { createMachine, field, model, type Machine } from "../src/index.ts";
import { startPostgres } from "./postgres.ts";

let database: Awaited<ReturnType<typeof startPostgres>>;
let outside: pg.Pool;
const open: Machine[] = [];
beforeAll(async () => {
  database = await startPostgres();
  outside = new pg.Pool({ connectionString: database.url });
  outside.on("error", () => {}); // the server is stopped at the end
}, 60_000);
vi.setConfig({ testTimeout: 20_000 });
afterAll(async () => {
  await Promise.all(open.map((one) => one.close()));
  await outside.end();
  await database.stop();
});
const start = async () => {
  const machine = await createMachine({ database: database.url, find: () => undefined });
  open.push(machine);
  return machine;
};
/** Two that wait for each other: the database ends the one that looks first. This one looks late. */
async function patient(): Promise<pg.PoolClient> {
  const client = await outside.connect();
  await client.query("set deadlock_timeout = '15s'");
  return client;
}

test("a start that waits for another one doesn't wait inside the database", async () => {
  const other = await outside.connect();
  await other.query("select pg_advisory_lock(7294)");
  let isThere = false;
  const starting = start().then(() => (isThere = true));
  await vi.waitFor(async () => {
    const asked =
      "select 1 from pg_stat_activity where query like '%7294%' and pid not in ($1, $2)";
    const { rows } = await outside.query(asked, [(other as any).processID, 0]);
    expect(rows).not.toEqual([]);
  });
  const waits = "select 1 from pg_locks where locktype = 'advisory' and not granted";
  for (let look = 0; look < 10; look++)
    expect((await outside.query(waits)).rows, "waits in the database").toEqual([]);
  expect(isThere).toBe(false);
  await other.query("select pg_advisory_unlock(7294)");
  other.release();
  await starting;
});

test("what the database ended because two waited for each other is done again", async () => {
  const machine = await start();
  await outside.query(`create table pair (id int primary key, times int not null default 0);
    insert into pair values (1), (2);
    create function raise_both() returns void language plpgsql as $$ begin
      update pair set times = times + 1 where id = 1; perform pg_sleep(0.5);
      update pair set times = times + 1 where id = 2; end $$`);
  const other = await patient();
  await other.query("begin; update pair set times = times + 10 where id = 2");
  const both = machine.rows("select raise_both()");
  await other.query(
    "select pg_sleep(0.2); update pair set times = times + 10 where id = 1; commit",
  );
  await both;
  other.release();
  const { rows } = await outside.query("select times from pair order by id");
  expect(rows).toEqual([{ times: 11 }, { times: 11 }]);
});

test("an index the database gave up is made after all", async () => {
  const machine = await start();
  const fields = { place: field.text() };
  await machine.apply([model({ name: "shelf", fields })]);
  const other = await patient();
  await other.query(
    "begin; set local session_replication_role = replica; insert into shelf (owner, place) values ('bo', 'x')",
  );
  await machine.apply([model({ name: "shelf", fields, index: [["place"]] })]);
  const making =
    "select 1 from pg_stat_activity where query like 'create index%' and state = 'active'";
  await vi.waitFor(async () => expect((await outside.query(making)).rows).toHaveLength(1));
  // It waits for what whoever makes the index holds, and that one waits for this.
  await other.query("select pg_advisory_xact_lock(7299); commit");
  other.release();
  const good = `select indisvalid as good from pg_index where indexrelid = to_regclass('"shelf by place"')`;
  await vi.waitFor(async () => expect((await outside.query(good)).rows).toEqual([{ good: true }]), {
    timeout: 8000,
  });
});
