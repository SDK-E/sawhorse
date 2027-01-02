import { field, z } from "sawhorse";
import { afterAll, beforeAll, expect, test } from "vitest";
import { outcome, setting, text } from "../src/index.ts";
import { build, until } from "./house.ts";

const all = {
  seats: setting(field.number().min(1).max(50).default(12), { by: ["country", "plan", "person"] }),
  open: setting(field.boolean(), { public: true, section: "Door", by: ["organization"] }),
  begins: setting(field.clock().default("09:00"), { needsApproval: "owner" }),
  days: setting(field.list(field.choice("monday", "tuesday")).default(["monday"])),
  steps: setting(
    field
      .list(z.object({ name: field.text().min(2), needed: field.boolean() }))
      .default([{ name: "Ask", needed: true }]),
    { public: true },
  ),
  hello: text({ en: "Hello {name}", fr: "Bonjour {name}" }, { public: true }),
  renamed: setting(field.number().default(1), { was: "before" }),
  drafts: setting(field.number().default(3), { public: "signed-in" }),
  practice: setting(field.boolean().default(true), { public: ["role:admin", "role:owner"] }),
};
const shown = {
  canPay: outcome(() => !all.practice.get(), { public: true }),
  mine: outcome(({ who }) => `for ${who}`, { public: "signed-in" }),
};
const { seats, open, begins, hello, steps } = all;
let house: Awaited<ReturnType<typeof build>>;
beforeAll(async () => {
  house = await build(
    { ...all, ...shown, notOne: 5 },
    {
      dev: true,
      choices: { plan: ["free", "pro"] },
      find: { country: ({ organization }) => (organization === "acme" ? "FR" : undefined) },
    },
  );
});
afterAll(() => house.machine.close());
const nobody = { country: null, plan: null, who: null };

test("it comes as the code says, and counts as soon as somebody changed it", async () => {
  expect([seats.get(nobody), open.get({ who: null }), begins.get()]).toEqual([12, false, "09:00"]);
  await house.set("seats", 20);
  await until(() => seats.get(nobody) === 20);
  await expect(house.set("seats", 3, {}, "ana")).rejects.toThrow(
    "Only somebody with the role admin",
  );
});

test("what doesn't fit is refused, in words that say where", async () => {
  await expect(house.set("seats", 51)).rejects.toThrow(/50/);
  await expect(house.set("nothing", 1)).rejects.toThrow("There is no setting nothing.");
  await expect(house.set("steps", [{ name: "Ask" }, { name: "x" }])).rejects.toThrow(
    /^Line 2: name: /,
  );
  await expect(house.set("hello", { en: "Hi {nmae}", fr: "" })).rejects.toThrow("There is {name}.");
  await expect(house.set("days", ["sunday"])).rejects.toThrow("Line 1");
  await expect(house.set("seats", 5, { reason: " " })).rejects.toThrow();
  await expect(house.set("seats", 5, { whom: { organization: "acme" } })).rejects.toThrow(
    "the same for each organization",
  );
  await expect(house.set("seats", 5, { whom: { person: "no@house.example" } })).rejects.toThrow(
    "Nobody with",
  );
  await expect(house.set("open", true, { share: 10 })).rejects.toThrow("the same for each person");
  await expect(house.set("seats", 5, { until: "2020-01-01T00:00:00Z" })).rejects.toThrow(
    "before it begins",
  );
});

test("what is known of whoever asks counts without being said, and less than what was said about them", async () => {
  const [acme, other] = [{ who: "ben@acme" }, { who: "ben@other" }];
  await house.set("open", true, { whom: { country: "FR" } });
  await until(() => open.get(acme));
  expect(open.get(other)).toBe(false);
  await house.set("open", false, { whom: { organization: "acme" } });
  await until(() => !open.get(acme));
});

test("of the exceptions that fit, the one further back in the order wins, and the reason is told", async () => {
  const france = await house.set("seats", 21, { whom: { country: "FR" } });
  await house.set("seats", 22, { whom: { plan: "pro", country: "" } });
  await house.set("seats", 23, { whom: { plan: "pro", country: "FR" } });
  await house.set("seats", 24, { whom: { person: "ANA@house.example" } });
  await until(() => seats.get({ ...nobody, who: "ana@acme" }) === 24);
  expect(seats.get({ ...nobody, country: "FR" })).toBe(21);
  expect(seats.get({ ...nobody, country: "DE", plan: "pro" })).toBe(22);
  expect(seats.get({ ...nobody, country: "FR", plan: "pro" })).toBe(23);
  const { why } = await house.visit("all/seats?country=FR&plan=pro&person=ana@house.example");
  expect(why.map(({ value }: any) => value)).toEqual([24, 23, 22, 21, 20, 12]);
  expect(why[1]).toMatchObject({
    people: "pro, France",
    by: "boss@house.example",
    reason: "a test",
  });
  await house.press("setting-take-back", { id: france });
  await until(() => seats.get({ ...nobody, country: "FR" }) === 20);
  await house.press("setting-take-back", { id: france, back: false });
  await until(() => seats.get({ ...nobody, country: "FR" }) === 21);
  await house.set("seats", null, { whom: { country: "FR" }, usual: true });
  await until(() => seats.get({ ...nobody, country: "FR" }) === 20);
  await house.set("open", true, { whom: { organization: "acme" } });
  await until(() => open.get({ who: "ana@acme" }));
  expect(open.get({ who: "ana" })).toBe(false);
});

test("a part of the people is always the same part, and grows", async () => {
  const people = Array.from({ length: 1000 }, (_, n) => `person-${n}`);
  const among = () => people.filter((who) => seats.get({ ...nobody, who }) === 40);
  await house.set("seats", 40, { share: 10 });
  await until(() => among().length > 0);
  const few = among();
  expect(few.length).toBeGreaterThan(70);
  expect(few.length).toBeLessThan(130);
  await house.set("seats", 40, { share: 30 });
  await until(() => among().length > 200);
  expect(among()).toEqual(expect.arrayContaining(few));
});

const at = (ms: number) => new Date(Date.now() + ms).toISOString();
test("it begins and ends at its moment, without anybody doing anything", async () => {
  await house.set("open", true, { from: at(400), until: at(900) });
  await until(() => open.lines!.some(({ from }) => from > Date.now()));
  expect(open.get({ who: null })).toBe(false);
  const { next } = await house.visit("values", "ana");
  expect(next).toBeGreaterThan(0);
  expect(next).toBeLessThan(400);
  await until(() => open.get({ who: null }));
  await until(() => !open.get({ who: null }));
  const [line] = (await house.visit("all/open")).history;
  expect(line.state).toBe("Over");
});

test("a grave one waits for the yes of somebody else, also when it is taken back", async () => {
  const asked = await house.press("setting-set", {
    setting: "begins",
    value: "10:00",
    reason: "later",
  });
  expect([asked.status, begins.get()]).toEqual(["waiting", "09:00"]);
  const yes = async () => {
    const [question] = await house.machine.waiting({ who: "owner" });
    await house.machine.answer(question!.id, true, { who: "owner" });
  };
  await yes();
  const { output } = await house.machine.settled(asked.id);
  await until(() => begins.get() === "10:00");
  expect((await house.press("setting-take-back", { id: output })).status).toBe("waiting");
  await yes();
  await until(() => begins.get() === "09:00");
});

test("some settings are only for people with an account or a role, and what comes of one may be for all", async () => {
  const seen = async (who: string | null, path = "values") =>
    (await house.visit(path, who as string)).values;
  const everybody = ["canPay", "open", "steps"];
  for (const who of ["guest:1", null])
    expect(Object.keys(await seen(who)).toSorted()).toEqual(everybody);
  expect(await seen("ana")).toMatchObject({ drafts: 3, mine: "for ana" });
  expect(await seen("ana")).not.toHaveProperty("practice");
  expect(await seen("boss")).toMatchObject({ practice: true });
  // Naming one doesn't open it, and sends nothing else.
  const path = "values?only=practice,canPay,seats";
  expect(await seen("ana", path)).toEqual({ canPay: false });
  expect(await seen("boss", path)).toEqual({ canPay: false, practice: true });
  // While one builds, the page is told why, and only then.
  const { closed } = await house.visit(path, "ana");
  expect(closed.practice).toContain("is for role:admin or role:owner");
  expect(closed.seats).toContain("the server alone");
  await house.set("practice", false);
  await until(() => !all.practice.get());
  expect(await seen("guest:1")).toMatchObject({ canPay: true });
});

test("a page gets what is public and nothing else, in its language", async () => {
  await house.set("hello", { en: "Hi {name}", fr: "" });
  await until(() => hello.say("en", { name: "Ana" }) === "Hi Ana");
  expect(hello.say("fr-CA", { name: "Ana" })).toBe("Hi Ana");
  const { values, texts } = await house.visit("values?language=fr&organization=acme", "guest:1");
  expect(values).toEqual({ open: false, steps: steps.get(), canPay: true });
  expect(texts).toEqual({ hello: "Hi {name}" });
  expect((await house.visit("values", "ana@acme")).values.open).toBe(true);
  for (const path of ["all", "all/seats"]) {
    await expect(house.visit(path, "ana")).rejects.toThrow("Only for people with the role admin");
    await expect(house.visit(path, "guest:1")).rejects.toThrow("Only for people");
  }
  const lines = await house.visit("all");
  expect(lines.map(({ name }: any) => name)).toEqual(Object.keys(all));
  expect(lines.find(({ name }: any) => name === "steps").field).toMatchObject({
    type: "list",
    fields: [{ fields: [{ name: "name" }, { name: "needed" }] }],
  });
});

test("a new name keeps what was changed, and what no longer fits doesn't count", async () => {
  await house.machine.rows(
    `insert into sawhorse.call (name, key, status) values ('by-hand', 'x', 'done')`,
  );
  const [call] = await house.machine.rows<{ id: string }>(
    `select id from sawhorse.call where key = 'x'`,
  );
  await house.machine.rows(
    `with here as (select set_config('app.call', $1, false)) insert into setting_change (setting, value, whom, "from", reason)
     select * from (values ('before', '7'::jsonb, '{}'::jsonb, now(), 'a'), ('seats', '"many"', '{}', now(), 'b')) v where (select count(*) from here) = 1`,
    [call!.id],
  );
  await until(() => all.renamed.get() === 7);
  expect(seats.get(nobody)).toBe(12);
  const { history } = await house.visit("all/seats");
  expect(history[0].state).toMatch(/^No longer fits: /);
});

test("asked too early it says so", () => {
  expect(() => setting(field.number().default(1)).get()).toThrow("isn't known yet");
  expect(() => setting(field.number())).toThrow("needs how it comes");
});

test("every place can be picked, however many there are", async () => {
  await house.machine.rows(
    "insert into people.organization select 'place' || n, 'Place ' || n from generate_series(1, 1100) n",
  );
  const { known } = await house.visit("all/open");
  expect(known.organization).toHaveLength(1101);
});
