import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { action, createMachine, sql, type Action, type Machine } from "../src/index.ts";
import { poolOf } from "../src/part.ts";
import { startPostgres } from "./postgres.ts";

const here = "select current_setting('app.who') as who, current_setting('app.roles') as roles";
let hold: Promise<void> | undefined;
let begun = () => {};

const wipe = action({ name: "wipe", roles: ["admin"], execute: () => sql(here) });
const look = action({ name: "look", execute: () => sql(here) });
const all: Action[] = [
  wipe,
  look,
  action({ name: "members", roles: ["user"], execute: () => "in" }),
  action({ name: "pay", needsApproval: (n: number) => n > 500 && "manager", execute: (n) => n }),
  action({ name: "lend", needsApproval: "organization:owner", execute: () => "lent" }),
  action({ name: "ask-nobody", needsApproval: true, execute: () => "yes" }),
  {
    ...action({
      name: "helper",
      execute: async (what: string, { call }) => call(what === "wipe" ? wipe : look, null),
    }),
    kind: "agent",
  },
  {
    ...action({ name: "double", execute: (_: null, { call }) => call(look, null) }),
    kind: "agent",
    asPerson: true,
  },
  {
    ...action({ name: "through", execute: (_: null, { call }) => call(of("double"), null) }),
    kind: "agent",
  },
  action({
    name: "keep",
    execute: async (text: string, { step }) => {
      const [row] = await step("write", () =>
        sql<{ id: string }>(
          "insert into things (owner, text) values (current_setting('app.who'), $1) returning id",
          [text],
        ),
      );
      begun();
      await hold;
      await step("more", () =>
        sql("update things set text = text || '!' where id = $1", [row!.id]),
      );
      return sql("select owner, text from things where id = $1", [row!.id]);
    },
  }),
];
const find = (name: string) => all.find((one) => one.name === name);
const of = (name: string) => find(name) as Action;

/** What sign-in puts in place of core's own: here a table that a test can change. */
const ROLES = `create table given (who text, role text);
  insert into given values ('ana', 'admin'), ('bo', 'manager'), ('eva@acme', 'organization:owner'), ('eva@other', 'organization:owner');
  create or replace function sawhorse.roles(who text, agent text default null) returns text[] language sql stable as $$
    select case when who is null then '{project}' when who like 'guest:%' then '{guest}' when who = 'gone' or agent = 'key:dead' then '{}'
      else array['user'] || array(select role from given g where g.who = roles.who) end::text[] $$;
  create table things (id text primary key default gen_random_uuid(), owner text, text text);
  select sawhorse.guard('things');
  create table carts (id text primary key, owner text unique);
  select sawhorse.guard('carts')`;

const places: [string, () => Promise<{ url: string; stop: () => void | Promise<void> }>][] = [
  ["inside the process", async () => ({ url: "memory:", stop: () => {} })],
  ["on a server", startPostgres],
];

// oxlint-disable-next-line max-lines-per-function
describe.each(places)("who asks, with a database %s", (_place, start) => {
  let machine: Machine;
  let stop: () => void | Promise<void>;
  beforeAll(async () => {
    const place = await start();
    stop = place.stop;
    machine = await createMachine({ database: place.url, find });
    await poolOf(machine).query(ROLES);
    machine.work();
  }, 60_000);
  afterAll(async () => {
    await machine.close();
    await stop();
  });
  const run = async (name: string, input: unknown, who: string | null, agent?: string) =>
    machine.settled((await machine.start(of(name), input, { who, agent })).id);

  test("a role is asked for before it is written down, and again when it runs", async () => {
    await expect(run("members", null, "guest:1")).rejects.toMatchObject({
      code: "unauthenticated",
    });
    expect((await run("members", null, "ben")).output).toBe("in");
    await expect(run("wipe", null, "ben")).rejects.toMatchObject({ code: "forbidden" });
    expect((await run("wipe", null, "ana")).status).toBe("done");
    expect((await run("wipe", null, null)).status).toBe("done");
    await machine.rows("insert into given values ('cy', 'admin')");
    const due = new Date(Date.now() + 300);
    const { id } = await machine.start(of("wipe"), null, { who: "cy", due });
    await machine.rows("delete from given where who = 'cy'");
    expect(await machine.settled(id)).toMatchObject({
      trouble: expect.stringMatching(/role admin/),
    });
  });

  test("who has no access any more does nothing, and neither does a dead key", async () => {
    expect((await run("look", null, "gone")).trouble).toMatch(/no access/);
    expect((await run("look", null, "ana", "key:dead")).trouble).toMatch(/no access/);
  });

  test("a key does what its person may: they named what it is for", async () => {
    expect((await run("wipe", null, "ana", "key:1")).output).toEqual([
      { who: "ana", roles: "{user,admin}" },
    ]);
    await expect(run("wipe", null, "ben", "key:2")).rejects.toThrow(/role admin/);
    expect((await run("ask-nobody", null, "ana", "key:1")).status).toBe("waiting");
    const [question] = await machine.waiting({ who: "ana" });
    expect(await machine.answer(question!.id, false, { who: "ana" })).toBe(true);
  });

  test("an agent has less than its person, and asks for the rest", async () => {
    const plain = await run("helper", "look", "ana");
    expect(plain.output).toEqual([{ who: "ana", roles: "{user}" }]);
    expect((await machine.tree(plain.id)).map(({ agent }) => agent)).toEqual([null, "helper"]);
    const { id, status } = await run("helper", "wipe", "ana", "key:1");
    expect(status).toBe("waiting");
    const [question, ...more] = await machine.waiting({ who: "ana" });
    expect(more).toEqual([]);
    expect(question).toMatchObject({ name: "wipe:ask", agent: "key:1>helper" });
    expect(await machine.waiting({ who: "ana", agent: "key:1" })).toEqual([]);
    expect(await machine.answer(question!.id, true, { who: "ana", agent: "key:1" })).toBe(false);
    expect(await machine.answer(question!.id, true, { who: "ben" })).toBe(false);
    expect(await machine.answer(question!.id, true, { who: "ana" })).toBe(true);
    expect((await machine.settled(id)).output).toEqual([{ who: "ana", roles: "{user,admin}" }]);
    expect((await run("helper", "wipe", "ben")).trouble).toMatch(/role admin/);
  });

  const roles = async (name: string, who: string, agent?: string) =>
    ((await run(name, null, who, agent)).output as { roles: string }[])[0]!.roles;

  test("an agent that was given it has what its person has, and no more", async () => {
    expect(await roles("double", "ana")).toBe("{user,admin}");
    expect(await roles("double", "ben")).toBe("{user}");
    // Behind one that wasn't given it, or a key, it has less as well.
    expect(await roles("through", "ana")).toBe("{user}");
    expect(await roles("double", "ana", "key:1")).toBe("{user}");
  });

  test("somebody else says yes: who has the role, in an organization only its own", async () => {
    expect((await run("pay", 20, "ben")).output).toBe(20);
    const { id } = await run("pay", 900, "ben");
    const [question] = await machine.waiting({ who: "bo" });
    expect(question).toMatchObject({ who: "ben", asks: "manager", input: 900 });
    expect(await machine.answer(question!.id, true, { who: "ben" })).toBe(false);
    expect(await machine.answer(question!.id, true, { who: "bo" })).toBe(true);
    expect((await machine.settled(id)).output).toBe(900);

    await run("lend", null, "ben@acme");
    expect(await machine.waiting({ who: "eva@other" })).toEqual([]);
    expect(await machine.waiting({ who: "eva@acme" })).toHaveLength(1);
    await run("ask-nobody", null, null);
    expect(await machine.waiting({ who: "ana" })).toMatchObject([{ asks: "admin" }]);
  });

  test("a guest who signs in keeps what they did, also what runs at that moment", async () => {
    await run("keep", "first", "guest:2");
    const { promise, resolve: go } = Promise.withResolvers<void>();
    hold = promise;
    const isBegun = new Promise<void>((done) => (begun = done));
    const { id } = await machine.start(of("keep"), "second", { who: "guest:2" });
    await isBegun;
    await machine.become("guest:2", "dora");
    go();
    expect(await machine.settled(id)).toMatchObject({
      trouble: null,
      who: "dora",
      output: [{ owner: "dora", text: "second!" }],
    });
    expect(
      await machine.rows("select text from things where owner = 'dora' order by text"),
    ).toEqual([{ text: "first!" }, { text: "second!" }]);
    expect(await machine.list({ who: "guest:2" })).toEqual([]);
    const names = (await machine.list({ who: "dora" })).map(({ name }) => name);
    expect(names).toEqual(["become", "keep", "keep"]);
  });

  test("what a guest did can still be taken back, and what can be there once stays behind", async () => {
    const { id } = await run("keep", "third", "guest:4");
    await machine.become("guest:4", "fay");
    const client = await poolOf(machine).connect();
    await client.query("begin");
    await client.query("select set_config('app.call', $1, true)", [id]);
    await client.query("select sawhorse.undo($1)", [id]);
    await client.query("insert into carts values ('mine', 'fay'), ('theirs', 'guest:5')");
    await client.query("commit");
    client.release();
    expect(await machine.rows("select 1 from things where owner = 'fay'")).toEqual([]);
    await machine.become("guest:5", "fay");
    expect(await machine.rows("select owner from carts where id = 'theirs'")).toEqual([
      { owner: "guest:5" },
    ]);
  });
});
