import { afterAll, beforeAll, describe, expect, expectTypeOf, test } from "vitest";
import { z } from "zod";
import {
  action,
  createMachine,
  SawhorseError,
  sql,
  tool,
  workflow,
  type Action,
  type Machine,
} from "../src/index.ts";
import { startPostgres } from "./postgres.ts";

const count = { step: 0, flaky: 0, sent: 0 };
const wait = (ms: number) => new Promise((go) => setTimeout(go, ms));

const all: Action[] = [
  action({
    name: "add",
    inputSchema: z.object({ text: z.string().min(1) }),
    execute: async ({ text }) => {
      const [row] = await sql<{ id: string }>(
        "insert into notes (owner, text) values (current_setting('app.who'), $1) returning id",
        [text],
      );
      if (text === "break") throw new Error("broken on purpose");
      return row;
    },
  }),
  action({ name: "mine", execute: () => sql("select text from notes order by id") }),
  tool({ name: "careful", needsApproval: true, execute: ({ n }: { n: number }) => n * 2 }),
  action({
    name: "trip",
    execute: async ({ n }: { n: number }, context) => {
      const first = await context.step("first", () => {
        count.step += 1;
        return n + 1;
      });
      await context.sleep("rest", 50);
      const doubled = await context.call(all[2] as Action<{ n: number }, number>, { n: first });
      await context.step("write", () =>
        sql("insert into notes (owner, text) values (current_setting('app.who'), 'trip')"),
      );
      return doubled;
    },
  }),
  action({
    name: "flaky",
    effect: "send",
    retries: 2,
    execute: () => {
      count.flaky += 1;
      if (count.flaky < 3) throw new Error("not yet");
      return "at last";
    },
  }),
  action({
    name: "mixed",
    execute: async (_, { step }) => {
      await sql("select 1");
      await step("late", () => 1);
    },
  }),
];
const add = all[0]!;
all.push(
  action({
    name: "twice",
    execute: async ({ second, key }: { second: string; key?: string }, { call }) => {
      const one = await call(add, { text: "one", at: { a: 1, b: 2 } });
      const two = await call(add, { text: second, at: { b: 2, a: 1 } }, key);
      return [one, two].map((made) => (made as { id: string }).id);
    },
  }),
  action({
    name: "late",
    // Begins again from the top after the first call, and has another time then.
    execute: async (_: object, { call }) => call(add, { text: `at ${performance.now()}` }),
  }),
  action({
    name: "careless",
    execute: (_, { calls }) =>
      calls(["", "good"].map((text) => ({ action: all[0]!, input: { text, more: 1 }, key: text }))),
  }),
);
const find = (name: string) => all.find((one) => one.name === name);
const of = (name: string) => find(name) as Action;

const places: [string, () => Promise<{ url: string; stop: () => void | Promise<void> }>][] = [
  ["inside the process", async () => ({ url: "memory:", stop: () => {} })],
  ["on a server", startPostgres],
];

// One long story on each kind of database, so that a machine is started once.
// oxlint-disable-next-line max-lines-per-function
describe.each(places)("a machine with a database %s", (_place, start) => {
  let machine: Machine;
  let stop: () => void | Promise<void>;
  let stopWork: () => Promise<void>;
  beforeAll(async () => {
    Object.assign(count, { step: 0, flaky: 0 });
    const place = await start();
    stop = place.stop;
    machine = await createMachine({ database: place.url, find });
    await machine.rows(
      "create table notes (id bigint generated always as identity primary key, owner text, text text)",
    );
    await machine.rows("select sawhorse.guard('notes')");
    stopWork = machine.work();
  }, 60_000);
  afterAll(async () => {
    await machine.close();
    await stop();
  });
  const run = async (name: string, input: unknown, who = "ana", key?: string) =>
    machine.settled((await machine.start(of(name), input, { who, ...(key && { key }) })).id);

  test("does it, keeps it, and shows each person their own", async () => {
    expect((await run("add", { text: "one" })).status).toBe("done");
    expect((await run("mine", null)).output).toEqual([{ text: "one" }]);
    expect((await run("mine", null, "ben")).output).toEqual([]);
  });

  test("refuses a wrong input before anything is written down", async () => {
    await expect(machine.start(of("add"), { text: "" }, { who: "ana" })).rejects.toMatchObject({
      code: "invalid_input",
    });
  });

  test("also from inside another one: what is wrong never begins, and the rest goes on", async () => {
    const { id } = await machine.start(of("careless"), null, { who: "ana" });
    const { output } = await machine.settled(id);
    expect(output).toMatchObject([
      { code: "invalid_input", message: expect.stringContaining("add: text: This is needed") },
      { id: expect.anything() },
    ]);
    const [, ...inside] = await machine.tree(id);
    expect(inside.map(({ input }) => input)).toEqual([{ text: "good" }]);
  });
  test("a second call of an action with other input says that it needs a name", async () => {
    const twice = (second: string, key?: string) =>
      run("twice", { second, ...(key && { key }) }, "twice");
    const lost = await twice("two");
    expect(lost).toMatchObject({ status: "failed", output: { code: "core.call_needs_a_name" } });
    expect(lost.trouble).toContain('"add" is called a second time');
    const [first, second] = (await twice("two", "second")).output as string[];
    expect(first).not.toBe(second);
    const [once, again] = (await twice("one")).output as string[];
    expect(once).toBe(again);
    expect(await run("late", {}, "twice")).toMatchObject({ status: "done" });
  });

  test("the same key happens once", async () => {
    const [a, b] = await Promise.all([
      run("add", { text: "once" }, "cleo", "k"),
      run("add", { text: "once" }, "cleo", "k"),
    ]);
    expect(a.id).toBe(b.id);
    expect((await run("mine", null, "cleo")).output).toEqual([{ text: "once" }]);
  });

  test("a failure takes back what it wrote and says why", async () => {
    expect(await run("add", { text: "break" }, "dora")).toMatchObject({
      status: "failed",
      trouble: "broken on purpose",
    });
    expect((await run("mine", null, "dora")).output).toEqual([]);
  });

  test("goes through a step, a rest, a yes and a save, each once", async () => {
    const waiting = await run("trip", { n: 1 }, "eva");
    expect(waiting.status).toBe("waiting");
    const ask = (await machine.tree(waiting.id)).find(
      ({ status, name }) => status === "waiting" && name.includes(":"),
    );
    expect(ask).toMatchObject({ name: "careful:ask", input: { n: 2 } });
    expect(await machine.answer(ask!.id, true, { who: "eva" })).toBe(true);
    expect(await machine.answer(ask!.id, false, { who: "eva" })).toBe(false);
    expect(await machine.settled(waiting.id)).toMatchObject({ status: "done", output: 4 });
    expect(count.step).toBe(1);
    expect((await run("mine", null, "eva")).output).toEqual([{ text: "trip" }]);
  });

  test("a no is an end that says so", async () => {
    const { id } = await run("careful", { n: 1 });
    await machine.answer((await machine.tree(id))[1]!.id, false, { who: "ana" });
    expect(await machine.settled(id)).toMatchObject({
      status: "failed",
      trouble: "A person said no.",
    });
  });

  test("what an action takes is what it is given, unless it says otherwise", () => {
    type Letter = { message: string };
    expectTypeOf<Action<Letter>>().toEqualTypeOf<Action<Letter, any, Letter>>();
  });

  test("tries again when told to", async () => {
    expect((await run("flaky", null)).output).toBe("at last");
  });

  test("what leaves asks a person after a crash, also when it may be tried again", async () => {
    const { id } = await machine.start(of("flaky"), null, {
      who: "ana",
      due: new Date(Date.now() + 60_000),
    });
    // As a program leaves it that died over it: taken once, and no word of what went wrong.
    await machine.rows("update sawhorse.call set tries = 1, due = now() where id = $1", [id]);
    await expect.poll(async () => (await machine.tree(id))[1]?.name).toBe("flaky:again");
  });

  test("says what to do when a step comes after an open save", async () => {
    expect((await run("mixed", null)).trouble).toMatch(/step of its own/);
  });

  test("tells whoever listens, at once", async () => {
    const heard: unknown[] = [];
    all.push(
      action({
        name: "talk",
        execute: async (_, { tell }) => {
          await wait(30);
          tell({ text: "hello" });
          await wait(30);
        },
      }),
    );
    const { id } = await machine.start(of("talk"), null, { who: "ana" });
    const stopListening = machine.listen(id, (news) => heard.push(news));
    await machine.settled(id);
    stopListening();
    expect(heard).toContainEqual({ text: "hello" });
  });

  test("what isn't finished at a stop goes on after the next start", async () => {
    all.push(
      action({
        name: "slow",
        execute: async (_, { signal }) => {
          await new Promise((go, no) => {
            setTimeout(go, count.sent++ ? 10 : 60_000).unref();
            signal.addEventListener("abort", () => no(new Error("stopped")));
          });
          return "ok";
        },
      }),
    );
    count.sent = 0;
    const { id } = await machine.start(of("slow"), null, { who: "ana" });
    await wait(100);
    await stopWork();
    stopWork = machine.work();
    expect((await machine.settled(id)).status).toBe("done");
  });
});

test("an error nobody threw for them says what the project wants it to say", async () => {
  const [inner, meant] = [new Error("password of the database"), "That seat is taken."];
  const made = [
    action({ name: "breaks", execute: () => Promise.reject(inner) }),
    action({
      name: "refuses",
      execute: () => Promise.reject(new SawhorseError("conflict", meant)),
    }),
    workflow({
      name: "goes-on-alone",
      retries: 0,
      execute: () => Promise.reject(new SawhorseError("conflict", meant)),
    }) as Action,
  ];
  const heard: unknown[] = [];
  const quiet = await createMachine({
    database: "memory:",
    find: (name) => made.find((one) => one.name === name),
    say: (error, { name }) => {
      heard.push(error);
      return `Something went wrong in ${name}.`;
    },
  });
  quiet.work();
  const why = async (one: Action) =>
    (await quiet.settled((await quiet.start(one, null, { who: "ana" })).id)).trouble;
  expect(await why(made[0]!)).toBe("Something went wrong in breaks.");
  expect(await why(made[1]!)).toBe(meant);
  expect(heard).toEqual([inner]);
  // Nobody waits for a workflow: what it says is told here too.
  expect(await why(made[2]!)).toBe(meant);
  expect(heard).toMatchObject([inner, { message: meant }]);
  await quiet.close();
}, 20_000);
