import { action, createMachine, sql, type Action, type Machine } from "@sdk-e/sawhorse-core";
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from "vitest";
import type { AuthConfig, Mail } from "../src/config.ts";
import { createPeople, missingForAuth, people as whoIs, type People } from "../src/index.ts";
import { Browser } from "./browser.ts";
import { startPostgres } from "./postgres.ts";

const sent: Mail[] = [];
const mail = (one: Mail) => sent.push(one);
const say = (text: string, asked?: Headers) =>
  asked?.has("origin")
    ? text
        .replace("is your code for", "est votre code pour")
        .replace("Invalid code", "Ce n'est pas le code")
    : text;
const add = action({
  name: "add",
  execute: (text: string) =>
    sql("insert into notes (owner, text) values (current_setting('app.who'), $1)", [text]),
});
/** Belongs to the organization, so all its members have it. */
const share = action({
  name: "share",
  execute: (text: string) =>
    sql("insert into shared (owner, text) values (current_setting('app.org'), $1)", [text]),
});
const all: Action[] = [
  add,
  share,
  action({ name: "notes", execute: () => sql("select text from notes order by text") }),
  action({ name: "shared", execute: () => sql("select text from shared order by text") }),
  action({
    name: "who",
    execute: (whom: string) =>
      whoIs(
        whom === "admins"
          ? { role: "admin" }
          : whom.includes("@") && whom.includes(".")
            ? { email: whom }
            : whom,
      ),
  }),
  action({ name: "peek", execute: () => sql(`select email from people."user"`) }),
  action({ name: "wipe", roles: ["admin"], execute: () => "wiped" }),
  action({ name: "fire", roles: ["organization:owner"], execute: () => "fired" }),
];
const find = (name: string) => all.find((one) => one.name === name);

const auth = { organizations: true, apiKeys: true, roles: { admin: ["Root@example.test"] } };
const places: [string, () => Promise<{ url: string; stop: () => void | Promise<void> }>][] = [
  ["inside the process", async () => ({ url: "memory:", stop: () => {} })],
  ["on a server", startPostgres],
];

const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
const secure = (request: Request) => (request.headers.set("x-forwarded-proto", "https"), request);

// oxlint-disable-next-line max-lines-per-function
describe.each(places)("signing in, with a database %s", (_place, start) => {
  let machine: Machine;
  let stop: () => void | Promise<void>;
  let plain: People;
  let full: People;
  beforeAll(async () => {
    const place = await start();
    stop = place.stop;
    machine = await createMachine({ database: place.url, find });
    await machine.rows(
      "create table notes (id uuid primary key default gen_random_uuid(), owner text, text text)",
    );
    await machine.rows("select sawhorse.guard('notes')");
    await machine.rows(
      "create table shared (id uuid primary key default gen_random_uuid(), owner text, text text)",
    );
    await machine.rows("select sawhorse.guard('shared', 'owner = current_setting(''app.org'')')");
    // First as it comes, then with everything on: the same tables grow.
    plain = await createPeople({ machine, name: "Workshop", mail, dev: true, say });
    [full] = (await Promise.all(
      [1, 2].map(() => createPeople({ machine, name: "Workshop", mail, dev: true, auth })),
    )) as [People, People];
    machine.work();
  }, 60_000);
  afterAll(async () => {
    await machine.close();
    await stop();
  });

  const run = async (browser: Browser, name: string, input: unknown = null, due?: Date) => {
    const { who, agent } = await browser.asks();
    return machine.start(find(name)!, input, { who, agent, ...(due && { due }) });
  };
  const did = async (browser: Browser, name: string, input: unknown = null) =>
    machine.settled((await run(browser, name, input)).id);

  test("a guest signs in with a code from a mail and keeps what they did", async () => {
    const ana = new Browser(plain);
    const guest = await ana.asks();
    expect(guest.who).toMatch(/^guest:/);
    expect(guest.who).not.toContain(ana.jar.get("guest"));
    await did(ana, "add", "from before");
    const id = await ana.signIn("Ana@example.test".toLowerCase(), sent);
    expect(sent.at(-1)!.subject).toMatch(/^\d{6} est votre code pour Workshop$/);
    expect(await ana.asks()).toMatchObject({ who: id });
    expect(ana.jar.has("guest")).toBe(false);
    expect((await did(ana, "notes")).output).toEqual([{ text: "from before" }]);

    const phone = new Browser(plain);
    await did(phone, "add", "on the phone");
    expect(await phone.signIn("ana@example.test", sent)).toBe(id);
    expect((await did(phone, "notes")).output).toHaveLength(2);

    await ana.post("sign-out");
    expect((await ana.asks()).who).toMatch(/^guest:/);
    expect((await did(ana, "notes")).output).toEqual([]);
    expect((await phone.asks()).who).toBe(id);
  });

  test("a code works once, and not after three wrong ones", async () => {
    const eve = new Browser(plain);
    const email = "bo@example.test";
    await eve.post("email-otp/send-verification-otp", { email, type: "sign-in" });
    const otp = /\d{6}/.exec(sent.at(-1)!.text)![0];
    const wrong = otp === "000000" ? "000001" : "000000";
    for (let i = 0; i < 3; i++)
      expect(await eve.post("sign-in/email-otp", { email, otp: wrong })).toMatchObject({
        error: { message: "Ce n'est pas le code" },
      });
    expect((await eve.post("sign-in/email-otp", { email, otp })).status).toBeGreaterThan(399);
    const bo = new Browser(plain);
    await bo.signIn(email, sent);
    const used = /\d{6}/.exec(sent.at(-1)!.text)![0];
    expect((await eve.post("sign-in/email-otp", { email, otp: used })).status).toBeGreaterThan(399);
    expect((await eve.asks()).who).toMatch(/^guest:/);
  });

  test("two companies see nothing of each other, and who leaves has nothing left", async () => {
    const [cy, di, ed] = [new Browser(full), new Browser(full), new Browser(full)];
    const cyId = await cy.signIn("cy@example.test", sent);
    await di.signIn("di@example.test", sent);
    const acme = await cy.post("organization/create", { name: "Acme", slug: `acme` });
    const other = await di.post("organization/create", { name: "Other", slug: `other` });
    expect(await cy.asks()).toMatchObject({ who: `${cyId}@${acme["id"]}` });
    expect((await did(cy, "who", `${cyId}@${acme["id"]}`)).output).toMatchObject([
      { email: "cy@example.test", organization: { id: acme["id"], name: "Acme", image: null } },
    ]);
    await did(cy, "share", "plan of Acme");
    await did(di, "share", "plan of Other");
    expect((await did(cy, "shared")).output).toEqual([{ text: "plan of Acme" }]);
    expect((await did(di, "shared")).output).toEqual([{ text: "plan of Other" }]);
    expect((await di.post("organization/set-active", { organizationId: acme["id"] })).status).toBe(
      403,
    );

    await cy.post("organization/invite-member", { email: "ed@example.test", role: "member" });
    const [, invitationId] = /invitation=(\S+)/.exec(sent.at(-1)!.text)!;
    expect((await di.post("organization/accept-invitation", { invitationId })).status).toBe(403);
    const edId = await ed.signIn("ed@example.test", sent);
    expect((await ed.post("organization/accept-invitation", { invitationId })).status).toBe(200);
    expect((await did(ed, "shared")).output).toEqual([{ text: "plan of Acme" }]);
    // The owner of a company has a role there, and none in the project.
    expect((await did(cy, "fire")).output).toBe("fired");
    await expect(run(ed, "fire")).rejects.toMatchObject({ code: "forbidden" });
    await expect(run(cy, "wipe")).rejects.toMatchObject({ code: "forbidden" });

    // On another device they are where they work, at once.
    const phone = new Browser(full);
    await phone.signIn("ed@example.test", sent);
    expect((await phone.asks()).who).toBe(`${edId}@${acme["id"]}`);

    const later = await run(ed, "shared", null, new Date(Date.now() + 500));
    await cy.post("organization/remove-member", { memberIdOrEmail: "ed@example.test" });
    expect((await machine.settled(later.id)).trouble).toMatch(/no access/);
    expect((await ed.asks()).who).toBe(edId);
    expect((await did(ed, "shared")).output).toEqual([]);
    expect(other["id"]).not.toBe(acme["id"]);
  });

  test("who tells people something finds them by role, in one organization only", async () => {
    const [gil, hal] = [new Browser(full), new Browser(full)];
    const gilId = await gil.signIn("miller@example.test", sent);
    await hal.signIn("farmer@example.test", sent);
    const mill = await gil.post("organization/create", { name: "Mill", slug: "mill" });
    await hal.post("organization/create", { name: "Farm", slug: "farm" });
    const who = `${gilId}@${mill["id"]}`;
    expect(await full.having("organization:owner", who)).toEqual([who]);
    await expect(full.having("organization:owner")).rejects.toMatchObject({
      code: "invalid_input",
    });
    expect(await full.having("user")).toContain(gilId);
    expect(await full.having("admin")).not.toContain(gilId);
    expect(await full.emailOf(who)).toBe("miller@example.test");
    expect(await full.emailOf("guest:x")).toBeUndefined();
    // By mail address: alone, and where they work.
    const found = (await did(gil, "who", "Miller@example.test")).output as {
      id: string;
      organization: { name: string } | null;
    }[];
    expect(found.map(({ id, organization }) => [id, organization?.name])).toEqual([
      [gilId, undefined],
      [who, "Mill"],
    ]);
  });

  test("a role comes from the configuration or from an admin, and goes at once", async () => {
    const [root, fay] = [new Browser(full), new Browser(full)];
    await root.signIn("root@example.test", sent);
    const userId = await fay.signIn("fay@example.test", sent);
    expect((await did(root, "wipe")).output).toBe("wiped");
    const faye = {
      id: userId,
      name: "fay@example.test",
      email: "fay@example.test",
      roles: ["user"],
      image: null,
      organization: null,
    };
    expect((await did(root, "who", userId)).output).toEqual([faye]);
    const admins = (await did(root, "who", "admins")).output as { email: string }[];
    expect(admins.map(({ email }) => email)).toEqual(["root@example.test"]);
    expect((await did(root, "who", "guest:x")).output).toEqual([]);
    expect(await did(root, "peek")).toMatchObject({ status: "failed" }); // only through people()
    await expect(run(fay, "wipe")).rejects.toMatchObject({ code: "forbidden" });
    expect((await fay.post("admin/set-role", { userId, role: "admin" })).status).toBe(403);
    expect((await fay.post("update-user", { role: "admin" })).status).toBeGreaterThan(399);
    const seen = new Browser(full);
    for (const [name, value] of root.jar) seen.jar.set(name, value);
    await seen.post("admin/impersonate-user", { userId });
    expect(await seen.asks()).toMatchObject({
      who: userId,
      agent: expect.stringMatching(/^person:/),
    });
    expect((await root.post("admin/set-role", { userId, role: "admin" })).status).toBe(200);
    expect((await did(fay, "wipe")).output).toBe("wiped");

    // Taken out of the configuration: gone. What an admin gave stays.
    await createPeople({
      machine,
      name: "Workshop",
      mail,
      dev: true,
      auth: { organizations: true, apiKeys: true },
    });
    await expect(run(root, "wipe")).rejects.toMatchObject({ code: "forbidden" });
    expect((await did(fay, "wipe")).output).toBe("wiped");
    await createPeople({ machine, name: "Workshop", mail, dev: true, auth });
    expect((await did(root, "wipe")).output).toBe("wiped");

    const later = await run(fay, "notes", null, new Date(Date.now() + 500));
    await root.post("admin/ban-user", { userId });
    expect((await machine.settled(later.id)).trouble).toMatch(/no access/);
    expect((await fay.asks()).who).toMatch(/^guest:/);
  });

  test("a large organization takes everybody, and its own numbers count", async () => {
    const open = (organizations: NonNullable<AuthConfig["organizations"]>) =>
      createPeople({ machine, name: "Workshop", mail, dev: false, auth: { organizations } });
    const people = await open({ invitesPerHour: 120 });
    const lea = new Browser(people);
    await lea.signIn("lea@example.test", sent);
    const { id: organizationId } = await lea.post("organization/create", {
      name: "Big",
      slug: "big",
    });
    await machine.rows(`insert into people."user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
      select 'many' || n, 'Many ' || n, 'many' || n || '@example.test', true, now(), now() from generate_series(1, 150) n`);
    await machine.rows(
      `insert into people.member (id, "organizationId", "userId", role, "createdAt")
      select 'many' || n, $1, 'many' || n, 'member', now() from generate_series(1, 150) n`,
      [organizationId],
    );
    const whole = await (await lea.get("organization/get-full-organization")).json();
    expect(whole.members).toHaveLength(151);
    const invite = (n: number) =>
      lea.post("organization/invite-member", { email: `new${n}@example.test`, role: "member" });
    for (let n = 1; n <= 120; n++) expect((await invite(n)).status).toBe(200);
    expect((await invite(121))["error"].message).toContain("a lot of invitations");

    const small = new Browser(await open({ members: 151 }));
    await small.signIn("new1@example.test", sent);
    const [{ id: invitationId }] = await (
      await small.get("organization/list-user-invitations")
    ).json();
    const answer = await small.post("organization/accept-invitation", { invitationId });
    expect(answer["error"].message).toMatch(/limit reached/i);
    await createPeople({ machine, name: "Workshop", mail, dev: true, auth });
  });

  test("a record that asks has the roles its add-on says, and is never a person", async () => {
    const roles = async () => {
      const text = "select sawhorse.roles('record:sensor:a', 'key:b') as roles";
      return (await machine.rows<{ roles: string[] }>(text))[0]!.roles;
    };
    const [was] = await machine.rows<{ text: string }>(
      "select pg_get_functiondef('sawhorse.key_roles'::regproc) as text",
    );
    expect(await roles()).toEqual([]);
    await machine.rows(was!.text.replace("'{}'", "'{record}'"));
    expect(await roles()).toEqual(["record"]);
    await machine.rows(was!.text);
  });

  test("a key does the actions it names, in its person's name, and is dead once taken back", async () => {
    const gil = new Browser(full);
    const id = await gil.signIn("gil@example.test", sent);
    await did(gil, "add", "for the agent");
    const metadata = { actions: ["notes"] };
    const made = await gil.post("api-key/create", { name: "calendar", metadata });
    const asks = () =>
      full.whoAsks(new Request(gil.url, { headers: { authorization: `Bearer ${made["key"]}` } }));
    const asked = await asks();
    expect(asked).toEqual({ who: id, agent: `key:${made["id"]}`, actions: ["notes"], cookies: [] });
    const done = await machine.settled((await machine.start(find("notes")!, null, asked)).id);
    expect(done.output).toEqual([{ text: "for the agent" }]);
    // It opens nothing of the account itself.
    const account = await full.handler(
      new Request(`${gil.url}/api/auth/api-key/list`, {
        headers: { "x-api-key": made["key"], authorization: `Bearer ${made["key"]}` },
      }),
    );
    expect(account.status).toBe(401);

    const due = new Date(Date.now() + 500);
    const later = await machine.start(find("notes")!, null, { ...asked, due });
    await gil.post("api-key/delete", { keyId: made["id"] });
    await expect(asks()).rejects.toMatchObject({ code: "unauthenticated" });
    expect((await machine.settled(later.id)).trouble).toMatch(/no access/);
    expect(await machine.answer(later.id, true, asked)).toBe(false);
  });

  test("an account can be taken along and closed, by whoever signed in a moment ago", async () => {
    const [ida, jon] = [new Browser(full), new Browser(full)];
    const id = await ida.signIn("ida@example.test", sent);
    await jon.signIn("jon@example.test", sent);
    await did(ida, "add", "mine");
    const club = await ida.post("organization/create", { name: "Club", slug: "club" });
    const invited = { email: "jon@example.test", role: "member", organizationId: club["id"] };
    const { id: invitationId } = await ida.post("organization/invite-member", invited);
    await jon.post("organization/accept-invitation", { invitationId });
    await did(ida, "share", "ours");

    await machine.rows(`update people.session set "createdAt" = now() - interval '11 minutes'`);
    const code = "sign_in.again";
    await expect(ida.get("copy")).rejects.toMatchObject({ code });
    await expect(ida.post("forget-me")).rejects.toMatchObject({ code });
    await expect(ida.post("api-key/create", { name: "x" })).rejects.toMatchObject({ code });
    await ida.signIn("ida@example.test", sent);
    const devices = await (await ida.get("list-sessions")).json();
    expect(devices).toMatchObject([{ activeOrganizationId: club["id"] }]);

    const copy = await (await ida.get("copy")).json();
    expect(copy.person).toMatchObject({ email: "ida@example.test", devices: [{}] });
    expect(copy.organizations).toEqual(["Club"]);
    expect(copy.records.notes).toMatchObject([{ text: "mine", owner: id }]);
    expect(copy.calls.map(({ name }: { name: string }) => name)).toEqual(["add", "share"]);
    await expect(ida.post("forget-me")).rejects.toThrow("Only you own Club");
    const { members } = await (await ida.get("organization/get-full-organization")).json();
    const memberId = members.find(({ userId }: { userId: string }) => userId !== id).id;
    await ida.post("organization/update-member-role", { memberId, role: "owner" });
    expect(await ida.post("forget-me")).toMatchObject({ forgotten: true });
    expect((await ida.asks()).who).toMatch(/^guest:/);
    expect(await machine.rows("select from notes where owner = $1", [id])).toEqual([]);
    expect((await did(jon, "shared")).output).toEqual([{ text: "ours" }]);
  });

  test("nobody floods others with invitations, and a name in one is no letter", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const live = await createPeople({
      machine,
      name: "Workshop",
      mail,
      auth: { organizations: true },
    });
    const mia = new Browser(live);
    await mia.signIn("mia@example.test", sent);
    const name = `Prize\n${"come and take it ".repeat(20)}`;
    const { id: organizationId } = await mia.post("organization/create", { name, slug: "prize" });
    const invite = async (email: string) =>
      (
        await mia.post("organization/invite-member", {
          email,
          organizationId,
          role: "member",
          resend: true,
        })
      ).status;
    for (let n = 0; n < 5; n++) expect(await invite("noa@example.test")).toBe(200);
    expect(sent.at(-1)!.subject).toMatch(/to Prize come[\w ]{50}$/);
    expect(await invite("noa@example.test")).toBe(429);
    const many = await Promise.all(
      Array.from({ length: 51 }, (_, n) => invite(`n${n}@example.test`)),
    );
    expect(many.filter((status) => status === 429).length).toBeGreaterThan(0);
  });

  test("live, over https: closed cookies, and ten codes an hour for one address", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const live = await createPeople({ machine, name: "Workshop", mail, auth: { guests: false } });
    const hal = new Browser(live, "http://workshop.example");
    await expect(hal.asks()).rejects.toMatchObject({ code: "unauthenticated" });
    const window = new Request(`${hal.url}/_dev/all`);
    await expect(live.whoAsks(window)).rejects.toMatchObject({ code: "unauthenticated" });
    const built = { machine, name: "Workshop", mail, dev: true, auth: { guests: false } };
    const itself = new Request(`${hal.url}/_dev`);
    const near = await createPeople(built);
    for (const one of [window, itself]) expect((await near.whoAsks(one)).who).toMatch(/^guest:/);
    const ask = (n: number) =>
      live.handler(
        secure(
          new Request(`${hal.url}/api/auth/email-otp/send-verification-otp`, {
            method: "POST",
            headers: { "content-type": "application/json", "x-forwarded-for": `10.0.0.${n}` },
            body: JSON.stringify({ email: "Hal@example.test", type: "sign-in" }),
          }),
        ),
      );
    for (let n = 0; n < 10; n++) expect((await ask(n)).status).toBe(200);
    expect(await (await ask(11)).json()).toMatchObject({
      error: { message: expect.stringMatching(/^Too many codes/) },
    });
    for (const path of ["email-otp/request-password-reset", "forget-password/email-otp"]) {
      const headers = { "content-type": "application/json", "x-forwarded-for": "10.0.0.12" };
      const body = JSON.stringify({ email: "hal@example.test" });
      const asked = new Request(`${hal.url}/api/auth/${path}`, { method: "POST", headers, body });
      expect((await live.handler(secure(asked))).status).toBe(404);
    }
    const otp = /\d{6}/.exec(sent.at(-1)!.text)![0];
    const signIn = (origin: string) =>
      live.handler(
        secure(
          new Request(`${hal.url}/api/auth/sign-in/email-otp`, {
            method: "POST",
            headers: { "content-type": "application/json", origin, cookie: "a=b" },
            body: JSON.stringify({ email: "hal@example.test", otp }),
          }),
        ),
      );
    expect((await signIn("https://evil.example")).status).toBe(403);
    const answer = await signIn("https://workshop.example");
    expect(answer.headers.getSetCookie()[0]).toMatch(/^__Secure-.*HttpOnly.*Secure/i);
  });

  test("live: each address has a count of its own, also behind two servers, and reading has none", async () => {
    const live = await createPeople({ machine, name: "Workshop", mail });
    const asked = async (path: string, from: string, more: RequestInit) => {
      const request = secure(new Request(`http://workshop.example/api/auth/${path}`, more));
      request.headers.set("x-forwarded-for", from);
      return (await live.handler(request)).status;
    };
    const headers = { cookie: "__Secure-sawhorse.session_token=a" };
    for (let n = 0; n < 110; n++)
      expect(await asked("get-session", "198.51.100.7", { headers })).toBe(200);
    const wrong = (from: string) =>
      asked("sign-in/email-otp", from, {
        method: "POST",
        headers: { "content-type": "application/json", origin: "https://workshop.example" },
        body: JSON.stringify({ email: "nobody@example.test", otp: "000000" }),
      });
    for (let n = 0; n < 20; n++) await wrong("203.0.113.9, 198.51.100.1, 10.0.0.2");
    expect(await wrong("203.0.113.8, 198.51.100.1, 10.0.0.3")).toBe(429);
    expect(await wrong("203.0.113.9, 198.51.100.2, 10.0.0.2")).not.toBe(429);
    expect(await wrong("192.168.1.5")).not.toBe(429);
  });
});

// oxlint-disable-next-line max-lines-per-function
describe("an account elsewhere", () => {
  let machine: Machine;
  let people: People;
  let there = { sub: "1", email: "ada@example.test", verified: true, name: "Ada" };
  const url = "https://habits.example";
  beforeAll(async () => {
    for (const one of ["GOOGLE", "GITHUB"])
      for (const key of ["ID", "SECRET"]) vi.stubEnv(`${one}_CLIENT_${key}`, "x");
    const real = globalThis.fetch;
    vi.stubGlobal("fetch", async (to: string | URL | Request, how?: RequestInit) => {
      const address = String(to instanceof Request ? to.url : to);
      const { sub, email, verified, name } = there;
      if (address.includes("oauth2.googleapis.com/token")) {
        const id_token = `${part({ alg: "RS256" })}.${part({ sub, email, email_verified: verified, name })}.sig`;
        return Response.json({ access_token: "theirs", id_token, token_type: "Bearer" });
      }
      if (address.includes("github.com/login/oauth/access_token"))
        return Response.json({ access_token: "theirs", token_type: "bearer" });
      if (address === "https://api.github.com/user")
        return Response.json({ id: Number(sub), name, email });
      if (address === "https://api.github.com/user/emails")
        return Response.json([{ email, primary: true, verified }]);
      return real(to, how);
    });
    machine = await createMachine({ database: "memory:", find });
    const elsewhere = { providers: ["google", "github"] };
    people = await createPeople({ machine, name: "Habits", mail, auth: elsewhere, dev: true });
  });
  afterEach(() => vi.useRealTimers());
  afterAll(async () => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    await machine.close();
  });
  const leave = async (browser: Browser, provider: string, callbackURL = "/habits") => {
    const { url: to } = await browser.post("sign-in/social", { provider, callbackURL });
    const params = new URL(to).searchParams;
    expect(params.get("redirect_uri")).toBe(`${url}/api/auth/callback/${provider}`);
    return `callback/${provider}?${new URLSearchParams({ code: "c", state: params.get("state")! })}`;
  };

  test.each(["google", "github"])(
    "%s opens one here, the same next time, and keeps no keys",
    async (one) => {
      there = { sub: `${one.length}`, email: `${one}@example.test`, verified: true, name: "Ada" };
      const browser = new Browser(people, url);
      const back = await browser.get(await leave(browser, one));
      expect(back.headers.get("location")).toBe("/habits");
      const { who } = await browser.asks();
      expect(who).not.toMatch(/^guest/);
      there.email = "moved@example.test";
      const again = new Browser(people, url);
      await again.get(await leave(again, one));
      expect((await again.asks()).who).toBe(who);
      const kept = await machine.rows(
        `select "accessToken" a, "refreshToken" b, "idToken" c from people.account where "userId" = $1`,
        [who],
      );
      expect(kept).toEqual([{ a: null, b: null, c: null }]);
    },
  );

  test("is the one here with the same proved address, and nobody's when it isn't proved there", async () => {
    const before = new Browser(people, url);
    const id = await before.signIn("bea@example.test", sent);
    there = { sub: "20", email: "bea@example.test", verified: true, name: "Bea" };
    const browser = new Browser(people, url);
    await browser.get(await leave(browser, "google"));
    expect((await browser.asks()).who).toBe(id);
    for (const email of ["bea@example.test", "nobody-yet@example.test"]) {
      there = { sub: "30", email, verified: false, name: "Thief" };
      const thief = new Browser(people, url);
      const back = await thief.get(await leave(thief, "github"));
      expect(back.headers.get("location")).toMatch(/error=/);
      expect((await thief.asks()).who).toMatch(/^guest/);
    }
  });

  test("the way back works in the browser it began in, once, and leads only to our pages", async () => {
    there = { sub: "50", email: "eli@example.test", verified: true, name: "Eli" };
    const thief = new Browser(people, url);
    const link = await leave(thief, "google");
    const victim = new Browser(people, url);
    await victim.get(link);
    expect((await victim.asks()).who).toMatch(/^guest/);
    const own = await leave(thief, "google");
    await thief.get(own);
    const { who } = await thief.asks();
    expect(who).not.toMatch(/^guest/);
    await thief.post("sign-out");
    await thief.get(own);
    expect((await thief.asks()).who).toMatch(/^guest/);
    for (const callbackURL of ["https://evil.test/", "//evil.test", "/\\evil.test"])
      expect((await thief.post("sign-in/social", { provider: "google", callbackURL })).status).toBe(
        403,
      );
  });

  test("the page is told which ways there are, and what is missing is said with its repair", async () => {
    const ways = await (await new Browser(people, url).get("ways")).json();
    expect(ways).toMatchObject({
      user: null,
      mail: true,
      providers: ["google", "github"],
    });
    expect(missingForAuth({ providers: ["discord"] })[0]).toMatch(/^DISCORD_CLIENT_ID is missing/);
    const live = createPeople({ machine, name: "x", auth: { providers: ["discord"] } });
    await expect(live).rejects.toMatchObject({ code: "not_configured" });
  });
});

describe("Better Auth waits for the first who signs in", () => {
  let machine: Machine;
  let broken = true;
  const shaky = {
    roles: { keeper: ["ana@workshop.example"] },
    more: {
      get plugins() {
        if (broken) throw new Error("not now");
        return [];
      },
    },
  };
  const open = (given: AuthConfig) =>
    createPeople({ machine, name: "Workshop", auth: given, mail });
  const tables = () =>
    machine.rows("select 1 from information_schema.tables where table_schema = 'people'");
  beforeAll(async () => {
    machine = await createMachine({ database: "memory:", find: () => undefined });
  });
  afterAll(() => machine.close());

  test("guests don't need it, a program that was there before knows who signed in, and a failure is tried again", async () => {
    const [one, other] = [await open(shaky), await open(shaky)];
    const ana = new Browser(one);
    expect((await ana.asks()).who).toMatch(/^guest:/);
    expect(await (await ana.get("ways")).json()).toMatchObject({
      user: null,
      mail: true,
      providers: [],
    });
    expect(await tables()).toEqual([]);
    expect([await one.having("user"), await one.emailOf("7")]).toEqual([[], undefined]);

    await expect(ana.signIn("ana@workshop.example", sent)).rejects.toThrow();
    broken = false;
    const id = await ana.signIn("ana@workshop.example", sent);
    const { who } = await other.whoAsks(ana.request("/api/calls"));
    expect(who).toBe(id);
    const roles = async () =>
      (await machine.rows<{ all: string[] }>("select sawhorse.roles($1) as all", [id]))[0]!.all;
    expect(await roles()).toContain("keeper");
    const { user } = await (await ana.get("ways")).json();
    expect(user).toMatchObject({ id, roles: ["keeper", "user"] });

    // Started again, with another configuration, and before anybody comes.
    broken = true;
    await open({ ...shaky, roles: {} });
    expect(await roles()).toEqual(["user", "user"]);
  });
});
