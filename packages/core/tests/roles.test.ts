import pg from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { action, createMachine, model, field, sql, type Machine } from "../src/index.ts";
import { tables } from "../src/tables.ts";
import { startPostgres } from "./postgres.ts";

const note = model({ name: "note", fields: { text: field.text() } });
const write = action({
  name: "write",
  inputSchema: note.pick("text"),
  execute: (input) => note.create(input),
});
const spy = action({ name: "spy", execute: () => sql("select * from sawhorse.call") });
const role = action({ name: "role", execute: () => sql("select current_user as is") });
const all = [write, spy, role];

let server: Awaited<ReturnType<typeof startPostgres>>;
let admin: pg.Client;
const open: Machine[] = [];
const address = (name: string) =>
  server.url.replace("postgres@", `${name}@`).replace("/postgres?", `/${name}?`);

/** An account and a database of its own, as a hosting company gives them. */
async function account(name: string, may: string): Promise<void> {
  await admin.query(`create role ${name} login ${may}`);
  await admin.query(`create database ${name} owner ${name}`);
}
async function begin(name: string): Promise<Machine> {
  const machine = await createMachine({
    database: address(name),
    find: (one) => all.find((it) => it.name === one),
  });
  open.push(machine);
  await machine.apply([note, ...all]);
  machine.work();
  return machine;
}
const run = async (machine: Machine, one: (typeof all)[number], input: unknown = {}) =>
  machine.settled((await machine.start(one, input, { who: "ana" })).id);

beforeAll(async () => {
  server = await startPostgres();
  admin = new pg.Client(server.url);
  await admin.connect();
}, 60_000);
afterAll(async () => {
  for (const machine of open) await machine.close();
  await admin.end();
  await server.stop();
});

test("two projects with ordinary accounts stand on one server, each behind its own wall", async () => {
  await account("first", "createrole");
  await account("second", "createrole");
  const both = await Promise.all([begin("first"), begin("second")]);
  const roles = new Set<string>();
  for (const machine of both) {
    expect(await run(machine, write, { text: "hello" })).toMatchObject({ status: "done" });
    expect((await run(machine, spy)).trouble).toContain("permission denied");
    roles.add(((await run(machine, role)).output as { is: string }[])[0]!.is);
    expect(await machine.read({ who: "bob" }, () => note.list())).toEqual([]);
    expect(await machine.read({ who: "ana" }, () => note.list())).toHaveLength(1);
  }
  expect(roles.size).toBe(2);
});

test("an account that may not make roles is told what to ask for, and then it goes", async () => {
  await account("third", "");
  const said = await begin("third").catch((error: Error) => error.message);
  const [, wanted] = /runs once: (.*;)/.exec(String(said)) ?? [];
  expect(wanted).toMatch(/^create role app_\d+; grant app_\d+ to third;$/);
  await admin.query(wanted!);
  expect(await run(await begin("third"), write, { text: "hello" })).toMatchObject({
    status: "done",
  });
});

test("a project from before keeps the role it has", async () => {
  await account("old", "createrole");
  const before = new pg.Client(address("old"));
  await before.connect();
  await before.query(
    "create schema sawhorse; create table sawhorse.version (version int not null)",
  );
  for (const text of tables.slice(0, 3)) await before.query(text);
  await before.query("insert into sawhorse.version values (3)");
  await before.end();
  const machine = await begin("old");
  expect(await run(machine, write, { text: "hello" })).toMatchObject({ status: "done" });
  expect((await run(machine, role)).output).toEqual([{ is: "app" }]);
});
