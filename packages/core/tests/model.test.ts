import { z } from "zod";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import {
  action,
  asProject,
  createMachine,
  field,
  forget,
  model,
  sql,
  undo,
  type Action,
  type Machine,
} from "../src/index.ts";
import { startPostgres } from "./postgres.ts";

const wait = (ms: number) => new Promise((go) => setTimeout(go, ms));
const tool = model({
  name: "garden-tool",
  description: "Something to borrow.",
  read: "everybody",
  unique: ["name"],
  fields: {
    name: field.text().min(2),
    price: field.money().optional(),
    out: field.boolean(),
    since: field.date().optional(),
    kind: field.choice("hand", "motor").default("hand"),
    tags: field.list(field.text()).default([]),
  },
});
const loan = model({
  name: "loan",
  fields: {
    tool: field.link("garden-tool"),
    until: field.time(),
    secret: field.longText().optional(),
  },
});
const remark = model({
  name: "remark",
  read: "with:loan",
  write: "with:loan",
  fields: { loan: field.link("loan"), words: field.text() },
});

/** Called like a type of PostgreSQL. */
const note = model({ name: "text", fields: { title: field.text() } });

/** What the log was told: each once, for as long as the program runs. */

/** Runs any code as an action, as this person. */
let work: () => Promise<unknown> = async () => undefined;
const anything = action({ name: "anything", execute: () => work() });
const all: Action[] = [anything, ...Object.values(tool.tools)];
let machine: Machine;
const use = async (made: Action, input: object) => {
  const { id } = await machine.start(made, input, { who: "ana" });
  return (await machine.settled(id)).output as any;
};
async function as<T>(who: string | null, does: () => Promise<T>): Promise<T> {
  work = does;
  const { id } = await machine.start(anything, null, { who });
  const { output, trouble, status } = await machine.settled(id);
  if (status === "failed") throw new Error(trouble ?? "");
  return output as T;
}

const places: [string, () => Promise<{ url: string; stop: () => void | Promise<void> }>][] = [
  ["inside the process", async () => ({ url: "memory:", stop: () => {} })],
  ["on a server", startPostgres],
];
// oxlint-disable-next-line max-lines-per-function
describe.each(places)("models, %s", (_place, start) => {
  let stop: () => void | Promise<void>;
  let drill: { id: string };
  beforeAll(async () => {
    const place = await start();
    stop = place.stop;
    machine = await createMachine({
      database: place.url,
      find: (name) => all.find((one) => one.name === name),
    });
    await machine.apply([loan, remark, note, tool]);
    machine.work();
  }, 60_000);
  afterAll(async () => {
    await machine.close();
    await stop();
  });

  test("a record comes back as it was written, with what was left out", async () => {
    const made = await as("ana", () =>
      tool.create({ name: "Drill", price: 12.35, since: "2026-12-31" }),
    );
    drill = made;
    expect(made).toEqual({
      id: expect.stringMatching(/^\w{12}$/),
      owner: "ana",
      created: expect.stringMatching(/^2/),
      name: "Drill",
      price: 12.35,
      out: false,
      since: "2026-12-31",
      kind: "hand",
      tags: [],
    });
    expect(await as("bo", () => tool.get(made.id))).toEqual(made);
  });

  test("put makes it, or changes the one that is the same, and only for who may", async () => {
    const put = (who: string, values: object) =>
      as(who, () => tool.put({ name: "Rake", ...values }));
    const made = await put("ana", { price: 3, kind: "motor" });
    // Many at once, and what isn't said stays: a default doesn't come back.
    const same = await Promise.all([1, 2, 3].map(() => put("ana", { price: 4 })));
    expect(same).toEqual(same.map(() => ({ ...made, price: 4 })));
    expect(await put("ana", {})).toEqual({ ...made, price: 4 });
    expect((await as("ana", () => tool.history(made.id))).at(-1)).toMatchObject({
      by: "ana",
      before: null,
    });
    await expect(put("bo", { price: 9 })).rejects.toThrow("may not write");
    expect(await as("ana", () => tool.count({ name: "Rake", price: 4 }))).toBe(1);
    await expect(as("ana", () => note.put({ title: "x" }))).rejects.toThrow("Say in unique");
    await as("ana", () => tool.remove(made.id));
  });

  test("what is wrong is named by its field, and nothing is saved", async () => {
    await expect(as("ana", () => tool.create({ name: "x" }))).rejects.toThrow("garden-tool: name:");
    await expect(
      as("ana", () => tool.create({ name: "Saw", colour: "red" } as never)),
    ).rejects.toThrow("colour");
    await expect(as("ana", () => tool.create({ name: "Drill" }))).rejects.toThrow("already");
    expect(await as("ana", () => tool.count())).toBe(1);
  });

  test("only the owner writes, and nobody writes in another's name", async () => {
    await expect(as("bo", () => tool.change(drill.id, { out: true }))).rejects.toThrow("may not");
    await expect(as("bo", () => tool.remove(drill.id))).rejects.toThrow("may not");
    await expect(as("bo", () => tool.create({ name: "Axe", owner: "ana" }))).rejects.toThrow(
      "may not",
    );
    await expect(as("ana", () => tool.change("nothing", { out: true }))).rejects.toThrow("no such");
  });

  test("the project itself may, and only inside asProject", async () => {
    const seen = await as("bo", async () => {
      const [, own] = await Promise.all([
        asProject(() => tool.change(drill.id, { price: null })),
        loan.count(),
        asProject(() => loan.count()),
      ]);
      return { own, after: await tool.get(drill.id) };
    });
    expect(seen.after).not.toHaveProperty("price");
    await expect(
      as("bo", async () => {
        await asProject(() => tool.count());
        await tool.change(drill.id, { out: true });
      }),
    ).rejects.toThrow("may not");
  });

  test("of twenty who want the same one at once, one gets it", async () => {
    const { id } = drill;
    const taken = await Promise.allSettled(
      Array.from({ length: 20 }, (_, n) =>
        as(`n${n}`, () => asProject(() => tool.change(id, { out: true }, { out: false }))),
      ),
    );
    expect(taken.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
  });

  test("nobody sees another's record, nor links to it, nor what hangs on it", async () => {
    const mine = await as("ana", () =>
      loan.create({ tool: drill.id, until: "2027-01-02T10:00:00Z", secret: "s" }),
    );
    await as("ana", () => remark.create({ loan: mine.id, words: "scratched" }));
    expect(
      await as("bo", async () => [
        await loan.list(),
        await remark.list(),
        await sql("select * from loan"),
      ]),
    ).toEqual([[], [], []]);
    await expect(as("bo", () => loan.get(mine.id))).rejects.toThrow("no such loan");
    await expect(as("bo", () => remark.create({ loan: mine.id, words: "hello" }))).rejects.toThrow(
      "no such loan",
    );
    expect(await as("ana", () => remark.list())).toHaveLength(1);
    await as("ana", () => loan.remove(mine.id));
    expect(await as(null, () => remark.count())).toBe(0);
  });

  test("lists are narrowed, ordered and cut, and can't be tricked", async () => {
    await as("ana", async () => {
      for (const [name, price] of [
        ["Rake", 3],
        ["Hoe", 5],
        ["Mower", 80],
      ] as const)
        await tool.create({ name, price, kind: price > 9 ? "motor" : "hand", tags: [`t${price}`] });
    });
    const names = (options: Parameters<typeof tool.list>[0]) =>
      as("bo", async () => (await tool.list(options)).map(({ name }) => name));
    expect(await names({ where: { price: { above: 3, below: 90 } }, order: "price" })).toEqual([
      "Hoe",
      "Mower",
    ]);
    expect(await names({ where: { price: null } })).toEqual(["Drill"]);
    expect(await names({ where: { name: ["Hoe", "Rake"] }, order: "-name" })).toEqual([
      "Rake",
      "Hoe",
    ]);
    expect(await names({ where: { name: { has: "OW" }, kind: "motor" } })).toEqual(["Mower"]);
    expect(await names({ where: { tags: { has: "t5" } } })).toEqual(["Hoe"]);
    // One of them is enough, and what stands beside has to be true as well.
    const either = [{ name: { has: "ow" } }, { tags: { has: "t5" } }];
    expect(await names({ where: { either }, order: "name" })).toEqual(["Hoe", "Mower"]);
    expect(await names({ where: { either, kind: "motor" } })).toEqual(["Mower"]);
    expect(await names({ where: { either: [] } })).toEqual([]);
    await expect(
      as("bo", () => tool.first({ either: [{ name: undefined as never }] })),
    ).rejects.toThrow('"name"');
    expect(await names({ order: "name", limit: 1, skip: 1 })).toEqual(["Hoe"]);
    await expect(names({ order: 'name"; drop table loan; --' as never })).rejects.toThrow(
      "knows no",
    );
    await expect(names({ where: { 'x" or true --': 1 } as never })).rejects.toThrow("knows no");
  });

  test("every change is written down with who began it, and can be taken back", async () => {
    const { id } = await machine.start(
      tool.tools.change,
      { id: drill.id, since: "2020-01-01" },
      { who: "ana" },
    );
    expect((await machine.settled(id)).status).toBe("done");
    const [change] = await machine.rows<{ before: any; after: any }>(
      "select * from sawhorse.change where call = $1",
      [id],
    );
    expect([change?.before.since, change?.after.since]).toEqual(["2026-12-31", "2020-01-01"]);
    await expect(as("bo", () => undo(id))).rejects.toThrow("no call");
    expect(await as("ana", () => undo(id))).toBe(1);
    expect((await as("ana", () => tool.get(drill.id))).since).toBe("2026-12-31");
    await expect(as("ana", () => undo(id))).rejects.toThrow("changed the same since");
  });

  test("what an agent or a form doesn't mention stays as it was, and isn't asked for", async () => {
    const saw = await as("ana", () => tool.create({ name: "Saw", out: true, kind: "motor" }));
    await as("ana", () => tool.change(saw.id, { price: 5 }));
    const big = await use(tool.tools.change, { id: saw.id, name: "Big saw", price: null });
    expect(big).toMatchObject({ name: "Big saw", out: true, kind: "motor" });
    expect(big).not.toHaveProperty("price");
    expect(await use(tool.tools.list, { where: { name: "Big saw" } })).toHaveLength(1);
    await as("ana", () => tool.remove(saw.id));
  });

  test("a model may be called like a type of PostgreSQL", async () => {
    const made = await as("ana", () => note.create({ title: "Prices" }));
    expect(await as("ana", () => note.change(made.id, { title: "Rules" }))).toMatchObject({
      title: "Rules",
      owner: "ana",
    });
    await as("ana", () => note.remove(made.id));
    const [call] = await machine.rows<{ id: string }>(
      "select call::text as id from sawhorse.change where model = 'text' and after is null",
    );
    expect(await as("ana", () => undo(call!.id))).toBe(1);
    expect(await as("ana", () => note.list())).toMatchObject([{ title: "Rules" }]);
  });

  test("somebody is forgotten: what they said and had goes, others keep theirs", async () => {
    const guest = "guest:zoe";
    const change = (id: string, tags: string[]) => asProject(() => tool.change(id, { tags }));
    const mine = await as(guest, () => tool.create({ name: "Zoe's hoe" }));
    const kept = await as("ana", () => tool.create({ name: "Rope" }));
    await as("bo", () => change(mine.id, ["of zoe"]));
    const failed = await machine.start(tool.tools.create, { name: "Zoe's hoe" }, { who: guest });
    await machine.settled(failed.id);
    await expect(as("bo", () => forget(guest))).rejects.toThrow("Only they themselves");
    await as("bo", () => asProject(() => forget([guest])));
    expect((await as("ana", () => tool.get(kept.id))).name).toBe("Rope");
    await expect(as("ana", () => tool.get(mine.id))).rejects.toThrow("no such");
    const left = await machine.rows(
      "select 1 from sawhorse.every_call c where c::text ~* 'zoe' union all select 1 from sawhorse.every_change c where c::text ~* 'zoe'",
    );
    expect(left).toHaveLength(0);
    expect(await machine.get(failed.id)).toMatchObject({ who: "gone", status: "failed" });
    await as("zed", () => tool.create({ name: "Zither" }).then(() => forget("zed")));
    expect(await as("bo", () => tool.count({ name: "Zither" }))).toBe(0);
    await as("ana", () => tool.remove(kept.id));
  });

  test("a page reads without a call, writes nothing, and hears of changes once", async () => {
    let heard = 0;
    const deaf = machine.listen("model:garden-tool", () => (heard += 1));
    const calls = await machine.rows("select 1 from sawhorse.call");
    expect(await machine.read({ who: "bo" }, () => tool.list())).toHaveLength(4);
    await expect(machine.read({ who: "ana" }, () => tool.create({ name: "Axe" }))).rejects.toThrow(
      "Reading can't",
    );
    expect(await machine.rows("select 1 from sawhorse.call")).toHaveLength(calls.length);
    await as("ana", async () => {
      for (const name of ["A1", "A2", "A3"]) await tool.create({ name });
    });
    await wait(100);
    deaf();
    expect(heard).toBe(1);
  });

  test("a model that grows keeps what is stored, and what could lose something is refused", async () => {
    const next = (fields: Record<string, any>, more = {}) =>
      machine.apply([
        model({ name: "loan", fields: { tool: field.link("garden-tool"), ...fields }, ...more }),
      ]);
    const one = await as("ana", () =>
      loan.create({ tool: drill.id, until: "2027-01-02T10:00:00Z", secret: "kept" }),
    );
    const stored = async () =>
      (await machine.rows<any>("select * from loan where id = $1", [one.id]))[0];
    await next(
      { back: field.time(), days: field.number().default(3) },
      { changes: { back: "until" } },
    );
    expect(await stored()).toMatchObject({
      back: new Date("2027-01-02T10:00:00Z"),
      days: 3,
      secret: "kept",
    });
    await expect(next({ back: field.time(), days: field.text() })).rejects.toThrow(
      "days was number and is text now",
    );
    await expect(next({ back: field.time(), must: field.text() })).rejects.toThrow(
      "Give the field .default",
    );
    await next({ back: field.time(), days: field.number() }, { read: "everybody" });
    expect(await machine.read({ who: "bo" }, () => sql("select * from loan"))).toHaveLength(1);
  });
});

test("a file and a picture in a record are links, so the rules of links hold for them", () => {
  const fields = { paper: field.file(), photo: field.image().optional() };
  expect(model({ name: "loan", fields }).fields).toMatchObject([
    { name: "paper", type: "file", link: "stored-file", optional: false },
    { name: "photo", type: "image", link: "stored-file", optional: true },
  ]);
});

test("a model says what is wrong with its description", () => {
  expect(() => model({ name: "My Tool", fields: {} })).toThrow("small letters");
  expect(() => model({ name: "x", fields: { owner: field.text() } })).toThrow("already");
  expect(() => model({ name: "x", fields: { a_b: field.text() } })).toThrow("letters and digits");
});

test("a group and a list say what is in them", () => {
  const steps = field.list(z.object({ what: field.text(), needed: field.boolean() }));
  const [hours, list, days] = model({
    name: "x",
    fields: {
      hours: z.object({ opens: field.clock() }),
      steps,
      days: field.list(field.choice("a")),
    },
  }).fields;
  expect(hours).toMatchObject({ type: "other", fields: [{ name: "opens", type: "clock" }] });
  expect(list).toMatchObject({
    type: "list",
    fields: [{ fields: [{ name: "what" }, { type: "boolean" }] }],
  });
  expect(days).toMatchObject({ fields: [{ type: "choice", options: ["a"] }] });
});

test("some fields, partly: what isn't given stays away, and no default takes its place", () => {
  const some = tool.pick("name", "kind", "tags");
  expect(some.parse({ name: "Rake" })).toEqual({ name: "Rake", kind: "hand", tags: [] });
  expect(some.partial().parse({ kind: "motor" })).toEqual({ kind: "motor" });
  expect(some.partial().extend({ id: z.string() }).parse({ id: "a" })).toEqual({ id: "a" });
  const shop = model({
    name: "shop",
    fields: { open: field.boolean().default(true), far: field.boolean() },
  });
  expect(shop.pick("open", "far").partial().parse({})).toEqual({});
  expect(some.partial({ name: true }).parse({})).toEqual({ kind: "hand", tags: [] });
});

test("a yes or no that may stay open is empty until somebody answers it", async () => {
  const opened = {
    helped: field.boolean().optional(),
    small: field.boolean().meta({ title: "Small?" }).describe("x").optional(),
  };
  const review = model({
    name: "review",
    fields: { ...opened, seen: field.boolean().meta({ title: "Read" }) },
  });
  expect(review.fields).toMatchObject([
    { name: "helped", type: "boolean", optional: true },
    { name: "small", label: "Small?", optional: true },
    { name: "seen", label: "Read", optional: false, default: false },
  ]);
  const input = z.object(opened);
  expect(input.parse({})).toEqual({});
  expect(input.parse({ helped: false })).toEqual({ helped: false });
});
