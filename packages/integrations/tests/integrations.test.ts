import { sql, z } from "sawhorse";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { firstOf, service, type Service } from "../src/index.ts";
import { build, until } from "./house.ts";
import { standIn } from "./stand-in.ts";

let there: Awaited<ReturnType<typeof standIn>>;
let house: Awaited<ReturnType<typeof build>>;
let calendar: Service;
let shared: Service;
let plain: Service;
let dead: Service;
const heard: unknown[] = [];
beforeAll(async () => {
  there = await standIn();
  const link = {
    authorize: `${there.url}/authorize`,
    token: `${there.url}/token`,
    scopes: ["read", "write"],
    client: () => ({ id: "us", secret: "ours" }),
  };
  const account = { get: "/me", id: (me: any) => me.id, name: (me: any) => me.name };
  calendar = service({
    name: "calendar",
    address: `${there.url}/api`,
    link,
    account,
    once: "idempotency-key",
  });
  shared = service({
    name: "shared",
    address: `${there.url}/api`,
    link,
    account,
    whose: "organization",
  });
  const byKey = { key: "API key", send: (key: string) => ({ "x-key": key }) };
  plain = service({ name: "plain", address: there.url, link: byKey, account });
  dead = service({ name: "dead", address: "http://localhost:45999", link: { key: "Key" } });
  calendar.heard<{ account: string; text: string }>({
    name: "calendar-moved",
    verify: ({ headers }) => headers.get("x-signature") === "good",
    account: (message) => message.account,
    execute: async ({ text }, client) =>
      void heard.push([client.owner, text, (await client.ask("GET /me")).name]),
  });
  house = await build({ calendar, shared, plain, dead });
});
afterAll(async () => {
  await house.machine.close();
  there.close();
});
beforeEach(() => {
  there.moods.length = there.asked.length = there.renewed = house.told.length = 0;
});

const link = async (who: string, name = "calendar", account = who) => {
  const way = (await house.visit(who, `/${name}/link?back=/notes`)).headers.get("location")!;
  const back = there.yes(way, account);
  return house.visit(who, back.slice(back.indexOf(`/${name}/back`)));
};
const list = async (who: string) => (await house.visit(who, "")).json();

test("somebody links an account, and only they work with it", async () => {
  await expect(house.as("ana", (c) => calendar.for(c).ask("GET /notes"))).rejects.toThrow(
    "integrations.not_linked Link an account at calendar first: /accounts",
  );
  const back = await link("ana");
  expect([back.status, back.headers.get("location")]).toEqual([303, "/notes"]);
  await house.as("ana", (c) => calendar.for(c).ask("POST /notes", { text: "Dentist" }));
  expect(await house.as("ana", (c) => calendar.for(c).ask("GET /notes"))).toEqual([
    { account: "ana", text: "Dentist" },
  ]);
  expect((await list("ana"))[0]).toMatchObject({ account: "ana at Calendar", may: true });
  expect((await list("ben"))[0].account).toBeUndefined();
  for (const who of ["ben", "guest:1", null])
    await expect(house.as(who, (c) => calendar.for(c).ask("GET /notes"))).rejects.toThrow(
      "not_linked",
    );
  expect(await house.as(null, () => calendar.owners())).toEqual(["ana"]);
});

test("the keys can be read nowhere, whatever role somebody has", async () => {
  const keys = there.keys();
  expect(keys.length).toBeGreaterThan(0);
  const all = await house.machine.rows(
    "select to_jsonb(c) as it from sawhorse.call c union all select to_jsonb(k) from integrations.key k union all select to_jsonb(a) from linked_account a",
  );
  for (const key of keys) expect(JSON.stringify(all)).not.toContain(key);
  await expect(house.as("boss", () => sql("select * from integrations.key"))).rejects.toThrow(
    "denied",
  );
  // Moved to the link of somebody else it opens nothing.
  await link("eva");
  const text = `update integrations.key set sealed = (select sealed from integrations.key where link <> k.link limit 1) from linked_account a, integrations.key k
    where k.link = a.id and a.owner = 'eva' and integrations.key.link = k.link`;
  await house.machine.rows(text);
  await expect(house.as("eva", (c) => calendar.for(c).ask("GET /me"))).rejects.toThrow(
    "link_again",
  );
});

test("nobody is given the account of another", async () => {
  const way = (await house.visit("mallory", "/calendar/link")).headers.get("location")!;
  const back = there.yes(way, "mallory");
  const path = back.slice(back.indexOf("/calendar/back"));
  expect((await house.visit("ben", path)).status).toBe(403);
  expect((await house.visit("ben", path.replace("state=", "state=x"))).status).toBe(403);
  expect((await house.visit("ben", "/calendar/link?back=https://evil.example/x")).status).toBe(303);
  expect((await house.visit("guest:1", "")).status).toBe(401);
});

test("keys that ran out are renewed once, however many ask", async () => {
  there.runOut();
  const work = () => house.as("ana", (c) => calendar.for(c).ask("GET /me"));
  const all = await Promise.all(Array.from({ length: 12 }, work));
  expect(new Set(all.map(({ name }) => name))).toEqual(new Set(["ana at Calendar"]));
  expect(there.renewed).toBe(1);
  // One that is about to run out is renewed before anybody says no.
  await house.machine.rows("update integrations.key set runs_out = now() + interval '5 seconds'");
  there.asked.length = 0;
  await work();
  expect([there.renewed, there.asked]).toEqual([2, ["GET /api/me"]]);
});

test("a limit is waited for, or says when to come back", async () => {
  const work = () => house.as("ana", (c) => calendar.for(c).ask("GET /me"));
  there.moods.push({ status: 429, after: "1" });
  const began = Date.now();
  expect((await work()).name).toBe("ana at Calendar");
  expect(Date.now() - began).toBeGreaterThan(900);
  there.moods.push({ status: 429, after: "600" });
  await expect(work()).rejects.toThrow("integrations.limit");
  there.asked.length = 0;
  await expect(work()).rejects.toThrow(/Try again in (600|59\d) seconds/);
  expect(there.asked).toEqual([]);
  await house.machine.rows("update integrations.key set rest = null");
});

test("an outage is tried again, and nothing is done twice", async () => {
  there.moods.push(500, 502);
  expect(await house.as("ana", (c) => calendar.for(c).ask("GET /me"))).toMatchObject({
    id: "n-ana",
  });
  there.notes.length = 0;
  there.moods.push("cut");
  await house.as("ana", (c) => calendar.for(c).ask("POST /notes", { text: "Once" }));
  expect(there.notes).toHaveLength(1);
  // This one has no header for it: nobody knows, so nobody tries.
  expect((await house.visit("ana", "/plain", { key: "plain" })).status).toBe(200);
  there.moods.push("cut");
  const other = house.as("ana", (c) =>
    firstOf(
      c,
      () => plain.for(c).ask("POST /notes", { text: "Here" }),
      () => calendar.for(c).ask("POST /notes", { text: "Or there" }),
    ),
  );
  await expect(other).rejects.toThrow("integrations.unsure");
  expect(there.notes.map(({ text }) => text)).toEqual(["Once", "Here"]);
});

test("the second one is asked when the first can't have done it", async () => {
  there.notes.length = 0;
  const work = () =>
    house.as("ben", (c) =>
      firstOf(
        c,
        () => dead.for(c).ask("POST /notes", { text: "Never" }),
        () => plain.for(c).ask("POST /notes", { text: "Second" }),
      ),
    );
  await expect(work()).rejects.toThrow("not_linked");
  await house.visit("ben", "/dead", { key: "any" });
  await house.visit("ben", "/plain", { key: "plain" });
  await work();
  expect(there.notes.map(({ text }) => text)).toEqual(["Second"]);
});

test("taken back over there: the key goes, and its person is told once", async () => {
  there.takeBack();
  const work = () => house.as("ana", (c) => calendar.for(c).ask("GET /me"));
  await expect(Promise.all([work(), work(), work()])).rejects.toThrow("integrations.link_again");
  await until(() => house.told.length > 0);
  await expect(work()).rejects.toThrow("link_again");
  expect(house.told).toMatchObject([{ to: "ana", title: "Link calendar again", url: "/accounts" }]);
  expect((await list("ana"))[0].trouble).toBeTruthy();
  await link("ana");
  expect((await work()).id).toBe("n-ana");
  expect((await list("ana"))[0].trouble).toBeFalsy();
  // The second time is told as well.
  there.takeBack();
  await expect(work()).rejects.toThrow("link_again");
  await until(() => house.told.length > 1);
  await link("ana");
});

test("what a key opens stays there: no other address, no word of the key", async () => {
  const get = (path: string) => house.as("ana", (c) => plain.for(c).ask(`GET ${path}` as "GET /"));
  await expect(house.as("ana", (c) => calendar.for(c).ask("GET /../token"))).rejects.toThrow(
    "leads away",
  );
  await expect(get("//evil.example/x")).resolves.toBeTruthy();
  await expect(get("/elsewhere")).rejects.toThrow("says 302");
  there.moods.push(400);
  await expect(get("/me")).rejects.toThrow('{"mood":400,"key":"…"}');
  expect((await house.visit("ana", "/plain", { key: "wrong" })).status).toBe(422);
  expect((await house.visit("ana", "/plain", {})).status).toBe(200);
  await expect(get("/me")).rejects.toThrow("not_linked");
});

test("an organization links one for all its members", async () => {
  expect((await house.visit("ana@acme", "/shared/link")).status).toBe(403);
  expect((await link("olga@acme", "shared", "Acme")).status).toBe(303);
  const me = (who: string) => house.as(who, (c) => shared.for(c).ask("GET /me"));
  expect((await me("ana@acme")).name).toBe("Acme at Calendar");
  for (const who of ["ana", "dan@other"]) await expect(me(who)).rejects.toThrow("not_linked");
  const seen = (await list("ana@acme")).find((one: any) => one.service === "shared");
  expect(seen).toMatchObject({ account: "Acme at Calendar", may: false });
});

test("a message from there reaches whoever linked that account, once", async () => {
  const body = JSON.stringify({ account: "n-ana", text: "Moved to 5" });
  expect(await house.hear("calendar-moved", body)).toBe(false);
  await house.hear("calendar-moved", body, { "x-signature": "good" });
  await house.hear("calendar-moved", body, { "x-signature": "good" });
  await house.hear("calendar-moved", body.replace("ana", "nobody"), { "x-signature": "good" });
  await until(() => heard.length > 0);
  await new Promise((next) => setTimeout(next, 200));
  expect(heard).toEqual([["ana", "Moved to 5", "ana at Calendar"]]);
});

test("a question becomes a tool: strangers' text, and a yes before it writes", async () => {
  const inputSchema = z.object({ day: z.string(), all: z.boolean().optional() });
  const find = calendar.tool({
    name: "find",
    description: "Finds",
    asks: "GET /days/:day/notes",
    inputSchema,
  });
  const add = calendar.tool({ name: "add", description: "Adds", asks: "POST /notes" });
  expect([find.untrusted, find.effect, find.needsApproval]).toEqual([true, "read", false]);
  expect([add.untrusted, add.effect, add.needsApproval]).toEqual([true, "send", true]);
  await house.as("ana", (c) => find.execute({ day: "../x?y", all: true }, c));
  expect(there.asked).toEqual(["GET /api/days/..%2Fx%3Fy/notes?all=true"]);
  await expect(house.as("ana", (c) => find.execute({ day: ".." }, c))).rejects.toThrow(
    "day is missing",
  );
});
