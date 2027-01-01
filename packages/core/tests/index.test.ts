import pg from "pg";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { createMachine, field, model, type Machine } from "../src/index.ts";
import { startPostgres } from "./postgres.ts";

let database: Awaited<ReturnType<typeof startPostgres>>;
let outside: pg.Pool;
const soon = { timeout: 8000 };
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
const start = async (url = database.url) => {
  const machine = await createMachine({ database: url, find: () => undefined });
  open.push(machine);
  return machine;
};
/** The same model as its code was at one time and another. */
const invoice = (index?: readonly (readonly any[])[]) =>
  model({
    name: "big-invoice",
    read: "everybody",
    fields: { place: field.text(), state: field.choice("open", "paid"), issued: field.date() },
    ...(index && { index }),
  });
const BY = "select indexname as name from pg_indexes where indexname like 'big% by %' order by 1";
const names = async () => (await outside.query(BY)).rows.map(({ name }) => name as string);

/** What a list gives, and how PostgreSQL found it with the rights of that person. */
async function planned<T>(machine: Machine, work: () => Promise<T>): Promise<[T, string]> {
  const asked: [string, unknown[]][] = [];
  const { query } = pg.Client.prototype;
  const spy = vi.spyOn(pg.Client.prototype, "query").mockImplementation(function (
    this: pg.Client,
    ...given: any[]
  ) {
    const text = String(given[0]?.text ?? given[0]);
    if (/^\s*select.*\blimit\b/is.test(text)) asked.push([text, given[1] ?? given[0].values]);
    return (query as any).apply(this, given);
  } as any);
  const given = await machine.read({ who: "bo" }, work).finally(() => spy.mockRestore());
  const client = await outside.connect();
  await client.query("begin; select sawhorse.enter(null, 'bo', null, true)");
  const { rows } = await client.query(`explain ${asked[0]![0]}`, asked[0]![1]);
  await client.query("rollback");
  client.release();
  return [given, rows.map((row) => row["QUERY PLAN"]).join("\n")];
}

test("a list is read straight from an index, in its order and behind the rules of who may read", async () => {
  const machine = await start();
  const made = invoice([["place", "-issued"]]);
  await machine.apply([made]);
  await vi.waitFor(
    async () => expect(await names()).toEqual(["big_invoice by place -issued"]),
    soon,
  );
  await outside.query(`set session_replication_role = replica; insert into big_invoice (owner, place, state, issued)
    select 'ana', 'p' || n % 20, 'open', date '2020-01-01' + n % 2000 from generate_series(1, 40000) n; analyze big_invoice; reset session_replication_role`);
  const [rows, plan] = await planned(machine, () =>
    made.list({ where: { place: "p1", state: "open" }, order: "-issued", limit: 50 }),
  );
  expect(rows).toHaveLength(50);
  expect(plan).toContain('Index Scan using "big_invoice by place -issued"');
  expect(plan).not.toContain("Sort");
  // What no index helps with is at least written out only for the 50.
  const [, other] = await planned(machine, () => made.list({ order: "state", limit: 50 }));
  expect(other).toMatch(/^Subquery Scan on t /);
});

test("it comes and goes with the model, and what isn't ours stays", async () => {
  await outside.query("create index by_hand on big_invoice (state)");
  const machine = await start();
  await machine.apply([invoice([["state", "place"], ["-created"]])]);
  const both = ["big_invoice by -created", "big_invoice by state place"];
  await vi.waitFor(async () => expect(await names()).toEqual(both), soon);
  await machine.apply([invoice()]);
  await vi.waitFor(async () => expect(await names()).toEqual([]), soon);
  const { rows } = await outside.query("select to_regclass('by_hand') as it");
  expect(rows[0].it).toBe("by_hand");
});

test("while it is made on a large table everybody goes on writing, and a start doesn't wait for it", async () => {
  // Somebody's long transaction: an index that is made beside the others waits for it before it is done.
  const long = await outside.connect();
  await long.query(
    "begin; set local session_replication_role = replica; insert into big_invoice (owner, place, state, issued) values ('bo', 'x', 'open', now())",
  );
  const machine = await start();
  const made = invoice([["place", "state"]]);
  await machine.apply([made]);
  await vi.waitFor(async () => expect(await names()).toHaveLength(1), soon);
  await machine.read({ who: null }, async () => void (await made.count()));
  await outside.query(
    "begin; set local session_replication_role = replica; insert into big_invoice (owner, place, state, issued) values ('bo', 'y', 'open', now()); commit",
  );
  await long.query("commit");
  long.release();
  const good =
    "select indisvalid as good from pg_index where indexrelid = '\"big_invoice by place state\"'::regclass";
  await vi.waitFor(
    async () => expect((await outside.query(good)).rows).toEqual([{ good: true }]),
    soon,
  );
});

test("one that was cut off half made is made again, by one of several programs", async () => {
  await outside.query(
    `update pg_index set indisvalid = false where indexrelid = '"big_invoice by place state"'::regclass`,
  );
  const two = await Promise.all([start(), start()]);
  await Promise.all(two.map((one) => one.apply([invoice([["place", "state"]])])));
  const good = `select indisvalid as good from pg_index where indexrelid = '"big_invoice by place state"'::regclass`;
  await vi.waitFor(
    async () => expect((await outside.query(good)).rows).toEqual([{ good: true }]),
    soon,
  );
});

test("in the database inside the process it is there at once", async () => {
  const machine = await start("memory:");
  await machine.apply([invoice([["place", "-issued"]])]);
  expect(await machine.rows(BY)).toEqual([{ name: "big_invoice by place -issued" }]);
  await machine.apply([invoice([["-issued"]])]);
  expect(await machine.rows(BY)).toEqual([{ name: "big_invoice by -issued" }]);
});

const listed = () =>
  model({ name: "listed", fields: { tags: field.list(field.text()) }, index: [["tags"]] });

test("a field that isn't there, or that is a list, is refused", () => {
  expect(() => invoice([["plcae"]])).toThrow('there is no field "plcae" for index');
  expect(listed).toThrow('an index can\'t look into "tags"');
});

test("a line that breaks while it waits for its turn ends nothing but that", async () => {
  const held = await outside.connect();
  await held.query("select pg_advisory_lock(7299)");
  const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
  const machine = await start();
  await machine.apply([invoice([["place", "state"]])]);
  const waiting = `select pg_terminate_backend(pid) from pg_stat_activity
    where datname = current_database() and query like '%pg_try_advisory_lock(7299)%' and pid <> pg_backend_pid()`;
  await vi.waitFor(async () => expect((await outside.query(waiting)).rows).not.toEqual([]), soon);
  await vi.waitFor(
    () => expect(warned).toHaveBeenCalledWith(expect.stringContaining("An index can't be made")),
    soon,
  );
  await held.query("select pg_advisory_unlock(7299)");
  held.release();
  warned.mockRestore();
});

test("of a model that is everybody's own, only the records of whoever asks are looked at", async () => {
  const machine = await start();
  const note = model({ name: "note", fields: { text: field.text(), read: field.boolean() } });
  const page = model({ name: "page", fields: { note: field.link(note), text: field.text() } });
  await machine.apply([note, page]);
  await outside.query(`set session_replication_role = replica;
    insert into note (id, owner, text, read) select 'n' || n, 'u' || n % 5000, 'x', true from generate_series(1, 40000) n;
    insert into note (id, owner, text) select 'b' || n, 'bo', 'x' from generate_series(1, 3) n;
    insert into page (owner, note, text) select 'bo', 'b' || n, 'x' from generate_series(1, 3) n;
    analyze note; analyze page; reset session_replication_role`);
  const lists = [{ where: { read: false } }, {}, { with: { pages: page } }] as const;
  for (const options of lists) {
    const [rows, plan] = await planned(machine, () => note.list(options));
    expect(rows).toHaveLength(3);
    expect(plan).toMatch(/Index Cond: \(owner = /);
    expect(plan).not.toContain("Seq Scan on note");
  }
  const everything = () => machine.read({ who: null }, () => note.count());
  expect(await everything()).toBe(40_003);
});

test("who may see the records of others still sees them, also when that stands in who may change them", async () => {
  const machine = await start();
  const text = { text: field.text() };
  const shown = [
    model({ name: "seen-a", read: ["own", "everybody"], fields: text }),
    model({ name: "seen-b", write: ["own", "everybody"], fields: text }),
    model({ name: "seen-c", read: [["own"], ["signed-in"]], fields: text }),
  ];
  await machine.apply(shown);
  for (const one of shown) {
    await outside.query(`set session_replication_role = replica;
      insert into ${one.name.replace("-", "_")} (owner, text) values ('ana', 'x'); reset session_replication_role`);
    expect(await machine.read({ who: "bo" }, () => one.list())).toHaveLength(1);
  }
});
