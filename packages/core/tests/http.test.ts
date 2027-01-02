import type { Hono } from "hono";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { z } from "zod";
import { createServer, doable, modelsOf, type Sender, type Thing } from "../src/http.ts";
import {
  action,
  createMachine,
  field,
  model,
  SawhorseError,
  tool,
  webhook,
  type Call,
  type Context,
  type Machine,
} from "../src/index.ts";

const sendMail = tool({ name: "send-mail", needsApproval: true, execute: () => "sent" });
const post = {
  ...action({ name: "post", execute: (_: unknown, { call }: Context) => call(sendMail, {}) }),
  kind: "agent",
};
const double = action({
  name: "double",
  execute: ({ n }: { n: number }) => {
    if (n < 0) throw new Error("password=hunter2");
    return n * 2;
  },
});
const add = action({
  name: "add",
  effect: "read",
  inputSchema: z.object({ n: z.number(), label: z.string() }),
  execute: ({ n, label }) => ({ [label]: n + 1 }),
});
const thought = model({ name: "thought", fields: { words: field.text(), done: field.boolean() } });
const answer = model({ name: "answer", fields: { to: field.link(thought), words: field.text() } });
const note = action({ name: "note", inputSchema: thought.pick("words"), execute: thought.create });
const paid: unknown[] = [];
const bill = webhook({
  name: "bill",
  inputSchema: z.object({ id: z.string(), euros: z.coerce.number() }),
  // It may look in the models: who sends may have a key that is kept there.
  verify: async ({ input, body, headers }) =>
    headers.get("x-length") === String(body.length) &&
    (await thought.count({ words: input.id })) < 1,
  execute: (input, { who }) => void paid.push({ ...input, who }),
});
const lend = action({
  name: "lend",
  inputSchema: z.object({ to: z.string() }),
  execute: ({ to }) => {
    if (to === "nobody") throw new Error("broken");
    throw new SawhorseError("conflict", "It is lent.", { details: [{ path: ["to"] }] });
  },
});
const guess = action({ name: "guess", limit: "3 per hour", execute: () => "wrong" });
const things: Thing[] = [guess, lend, bill, sendMail, post, double, add, note, thought, answer].map(
  (made) => ({
    kind: made.kind,
    name: made.name,
    file: `src/${made.name}.ts`,
    made,
  }),
);

let machine: Machine;
let live: Hono<any>;
let home: Hono<any>;
beforeAll(async () => {
  machine = await createMachine({
    database: "memory:",
    find: (name) => doable(things, name),
  });
  await machine.apply(modelsOf(things));
  machine.work();
  const options = {
    machine,
    project: () => ({ name: "x", things, notes: [] }),
    page: () => undefined,
    whoAsks: async ({ headers }: Request) => ({ who: headers.get("cookie") ?? "nobody" }),
  };
  live = createServer({ ...options, dev: false });
  home = createServer({ ...options, dev: true });
}, 60_000);
afterAll(() => machine.close());

const ana = { cookie: "ana" };
const ben = { cookie: "ben" };
const send = (path: string, body: unknown, who = ana, more = {}) =>
  live.request(path, {
    method: "POST",
    headers: { "content-type": "application/json", ...who, ...more },
    body: JSON.stringify(body),
  });
const get = async (path: string) => (await live.request(path)).json();
const until = async <T>(look: () => Promise<T | undefined>): Promise<T> => {
  for (;;) {
    const found = await look();
    if (found) return found;
    await new Promise((go) => setTimeout(go, 20));
  }
};

test("an action answers with what it gave; the same key does it once", async () => {
  const key = { "idempotency-key": "k" };
  const one = (await (await send("/api/actions/double", { n: 4 }, ana, key)).json()) as Call;
  expect(one).toMatchObject({ output: 8, status: "done" });
  const two = (await (await send("/api/actions/double", { n: 4 }, ana, key)).json()) as Call;
  expect(two.id).toBe(one.id);
  const bens = (await (await send("/api/actions/double", { n: 4 }, ben, key)).json()) as Call;
  expect(bens.id).not.toBe(one.id);
});

test("what goes wrong answers with the error as it was thrown", async () => {
  const response = await send("/api/actions/lend", { to: "Ben" });
  expect(response.status).toBe(409);
  const error = { code: "conflict", message: "It is lent.", details: [{ path: ["to"] }] };
  expect(await response.json()).toEqual({ error });
  expect((await send("/api/actions/lend", { to: "nobody" })).status).toBe(500);
});

test("what only reads has a plain address; what changes something has not", async () => {
  expect(await get("/api/actions/add?n=4&label=007")).toEqual({ "007": 5 });
  expect(await get("/api/actions/add?n=x&label=a")).toMatchObject({
    error: { code: "invalid_input" },
  });
  expect(await get("/api/actions/double?n=4")).toMatchObject({
    error: { message: expect.stringContaining("Send a POST") },
  });
});

test("somebody else's call isn't there, not to look at and not to answer", async () => {
  const { id } = (await (
    await send("/api/agents/post", { message: "Send a mail" })
  ).json()) as Call;
  const question = await until(async () =>
    ((await (await live.request(`/api/calls/${id}`, { headers: ana })).json()) as Call[]).find(
      ({ status, name }) => status === "waiting" && name.includes(":"),
    ),
  );
  for (const path of [`/api/calls/${id}`, `/api/calls/${id}/live`])
    expect((await live.request(path, { headers: ben })).status).toBe(404);
  expect((await send(`/api/calls/${question.id}/answer`, { yes: true }, ben)).status).toBe(404);
  expect((await send(`/api/calls/${question.id}/answer`, { yes: true })).status).toBe(200);
  expect((await machine.settled(id)).status).toBe("done");
});

test("another site can't start anything, a tool has no address and the window isn't live", async () => {
  const form = await live.request("/api/actions/double", { method: "POST", body: "n=1" });
  expect(form.status).toBe(400);
  expect((await send("/api/actions/send-mail", {})).status).toBe(404);
  expect((await live.request("/_dev/all", { headers: { host: "localhost" } })).status).toBe(404);
  expect((await home.request("/_dev/all", { headers: { host: "evil.example" } })).status).toBe(403);
  expect((await live.request("/_dev/models/x", { headers: { host: "localhost" } })).status).toBe(
    404,
  );
  expect((await home.request("/_dev/all", { headers: { host: "localhost:3000" } })).status).toBe(
    200,
  );
});

test("the window keeps what failed in sight when much happens after it", async () => {
  await send("/api/actions/lend", { to: "nobody" });
  for (let n = 0; n < 51; n++) await send("/api/actions/double", { n });
  const seen = await home.request("/_dev/all", { headers: { host: "localhost" } });
  const { calls } = (await seen.json()) as { calls: Call[] };
  expect(calls.filter(({ status }) => status === "done")).toHaveLength(50);
  expect(calls.at(-1)).toMatchObject({ name: "lend", status: "failed" });
});

test("a page lists what is one's own, hears when it changes, and can't write by itself", async () => {
  const line = await live.request("/api/live?of=thought", { headers: ana });
  const reader = line.body!.pipeThrough(new TextDecoderStream()).getReader();
  expect((await reader.read()).value).toContain("data: null");
  await send("/api/actions/note", { words: "buy seeds" });
  await send("/api/actions/note", { words: "Ben's" }, ben);
  expect((await reader.read()).value).toContain('data: "thought"');
  await reader.cancel();
  expect(await (await list({ where: { done: false } })).json()).toMatchObject([
    { words: "buy seeds" },
  ]);
  expect((await list({ where: { secret: 1 } })).status).toBe(400);
  const groups = async (options: object) =>
    live.request(
      `/api/models/thought/groups?options=${encodeURIComponent(JSON.stringify(options))}`,
      {
        headers: ana,
      },
    );
  const counted = await groups({ by: "done" });
  expect(counted.headers.get("x-models")).toBe("thought");
  expect(await counted.json()).toEqual([{ done: false, count: 1 }]);
  expect((await groups({ by: "secret" })).status).toBe(400);
  const along = await list({ with: { answers: "answer" } });
  expect(along.headers.get("x-models")).toBe("thought,answer");
  expect(await along.json()).toMatchObject([{ words: "buy seeds", answers: [] }]);
  const deep = { answers: { of: "answer", with: { to: { with: { answers: "answer" } } } } };
  expect((await list({ with: deep })).status).toBe(400);
  await send("/api/actions/note", { words: "water them" });
  const some = async (options: object) => ((await (await list(options)).json()) as []).length;
  expect([await some({ limit: 1 }), await some({ limit: 1, next: true })]).toEqual([1, 2]);
  for (const limit of [null, -1, 1.5])
    expect((await list({ with: { answers: { of: "answer", limit } } })).status).toBe(400);
  expect((await live.request("/api/live?of=thought,nothing")).status).toBe(404);
  expect((await send("/api/actions/create-thought", { words: "x" })).status).toBe(404);
});

/** What Ana's page asks. */
const list = async (options: object) =>
  live.request(`/api/models/thought?options=${encodeURIComponent(JSON.stringify(options))}`, {
    headers: ana,
  });

/** What Ana's page hears in the first moments. */
const firstWords = async (since: number) => {
  const at = `/api/live?of=thought,answer&since=${since}`;
  const reader = (await live.request(at, { headers: ana })).body!.getReader();
  setTimeout(() => void reader.cancel(), 200);
  let said = "";
  for (let part = await reader.read(); part.value; part = await reader.read())
    said += new TextDecoder().decode(part.value);
  return said.match(/(?<=data: ).*/g);
};

test("a page that says when it was drawn hears only of what changed since", async () => {
  // So far apart two computers of one project may be.
  const now = Date.now() + 1000;
  await send("/api/actions/note", { words: "drawn, then changed" });
  await vi.waitFor(async () => expect(await firstWords(now)).toEqual(['""', '"thought"']));
  expect(await firstWords(now + 5000)).toEqual(['""']);
  // From before this program was there: it can't know.
  expect(await firstWords(1)).toEqual(['""', '"thought"', '"answer"']);
});

test("a page gets no fewer than it asked for without a word, also for a thousand records by name", async () => {
  // All of what comes along, and never fewer at once than were asked for without a word.
  const mine = { words: "buy seeds" };
  const whole = await list({ where: mine, with: { answers: { of: "answer", limit: "all" } } });
  expect(await whole.json()).toMatchObject([{ words: "buy seeds", answers: [] }]);
  expect((await list({ limit: 501 })).status).toBe(400);
  // A question too long for an address comes as what is sent, and is answered the same.
  const long = {
    where: {
      words: ["buy seeds", ...Array.from({ length: 3000 }, (_, n) => `${n}-`.padEnd(21, "x"))],
    },
  };
  const sent = await send("/api/models/thought", { options: long });
  expect(sent.headers.get("x-models")).toBe("thought");
  expect(await sent.json()).toMatchObject([{ words: "buy seeds" }]);
  const sums = await send("/api/models/thought/groups", { options: { ...long, by: "done" } });
  expect(await sums.json()).toEqual([{ done: false, count: 1 }]);
});

/** Signed in by a header. */
const whoAsks = async ({ headers }: Request): Promise<Sender> => {
  const who = headers.get("x-who");
  if (!who) throw new SawhorseError("unauthenticated", "Sign in first.");
  if (who === "key") return { who: "ana", agent: "key:1", actions: ["double"] };
  if (who === "reader") return { who: "ana", agent: "key:2", actions: ["list-thought"] };
  return { who, cookies: ["a=1", "b=2"] };
};

test("with sign-in, a page leads there and back, and a key does only its own", async () => {
  const app = createServer({
    machine,
    dev: false,
    project: () => ({ name: "x", things, notes: [] }),
    page: () => async () => ({ html: "<p>here</p>" }),
    auth: async (request) => new Response(`auth ${new URL(request.url).pathname}`),
    whoAsks,
  });
  const ask = (path: string, who?: string, body?: unknown) =>
    app.request(path, {
      headers: { "content-type": "application/json", ...(who && { "x-who": who }) },
      ...(body !== undefined && { method: "POST", body: JSON.stringify(body) }),
    });
  const page = await ask("/orders?x=1");
  expect(page.headers.get("location")).toBe("/sign-in?back=%2Forders%3Fx%3D1");
  expect((await ask("/sign-in")).status).toBe(200);
  expect((await ask("/orders", "ana")).headers.getSetCookie()).toEqual(["a=1", "b=2"]);
  expect((await ask("/api/actions/double", undefined, { n: 1 })).status).toBe(401);
  const form = await app.request("/api/auth/x", { method: "POST", body: "a=1" });
  expect(await form.text()).toBe("auth /api/auth/x");
  const { id } = (await (await ask("/api/actions/double", "ana", { n: 1 })).json()) as Call;
  const keys = (await (await ask("/api/actions/double", "key", { n: 2 })).json()) as Call;
  expect(keys).toMatchObject({ output: 4, who: "ana", agent: "key:1" });
  expect((await ask(`/api/calls/${id}`, "key")).status).toBe(404);
  expect((await ask(`/api/calls/${keys.id}`, "key")).status).toBe(200);
  const closed = ["/api/actions/add?n=1&label=a", "/api/models/thought", "/api/live?of=thought"];
  for (const path of closed) expect((await ask(path, "key")).status).toBe(403);
  const more = encodeURIComponent('{"with":{"answers":"answer"}}');
  expect((await ask("/api/models/thought", "reader")).status).toBe(200);
  expect((await ask(`/api/models/thought?options=${more}`, "reader")).status).toBe(403);
  expect((await ask("/api/models/thought/groups", "reader")).status).toBe(200);
  expect((await ask("/api/models/thought/groups", "key")).status).toBe(403);
});

test("what went wrong is said in the language of whoever asks, and kept as it was written", async () => {
  const french: Record<string, string> = {
    "Write how many.": "Écrivez combien.",
    "It is lent.": "Il est prêté.",
  };
  const parts = z.array(z.object({ n: z.number("Write how many.") }));
  const order = action({
    name: "order",
    inputSchema: z.object({ parts, x: z.string() }),
    execute: () => 1,
  });
  const all = [...things, { kind: "action", name: "order", file: "", made: order }];
  const app = createServer({
    machine,
    project: () => ({ name: "x", things: all, notes: [] }),
    page: () => undefined,
    whoAsks: async () => ({ who: "ana" }),
    say:
      ({ headers }) =>
      (text) =>
        (headers.get("x-language") === "fr" && french[text]) || text,
    dev: false,
  });
  const ask = async (name: string, body: unknown, language: string) => {
    const headers = { "content-type": "application/json", "x-language": language };
    const request = { method: "POST", headers, body: JSON.stringify(body) };
    return (await (await app.request(`/api/actions/${name}`, request)).json()).error;
  };
  const wrong = await ask("order", { parts: [{}], x: 1 }, "fr");
  expect(wrong.details[0]).toEqual({ path: ["parts", 0, "n"], message: "Écrivez combien." });
  expect(wrong.message).toBe(`order: parts.0.n: Écrivez combien. x: ${wrong.details[1].message}`);
  const english = await ask("order", { parts: [{}], x: "" }, "en");
  expect(english.message).toBe("order: parts.0.n: Write how many.");
  const lent = await ask("lend", { to: "eva" }, "fr");
  expect(lent).toMatchObject({ code: "conflict", message: "Il est prêté." });
  expect((await ask("lend", { to: "eva" }, "en")).message).toBe("It is lent.");
  const call = (await machine.list({ who: "ana" })).find(({ name }) => name === "lend");
  expect(call!.trouble).toBe("It is lent.");
  const seen = await app.request(`/api/calls/${call!.id}`, { headers: { "x-language": "fr" } });
  expect(await seen.json()).toMatchObject([{ trouble: "Il est prêté.", output: { status: 409 } }]);
});

test("what is grave asks who signed in long ago to do it again, and so does saying yes to it", async () => {
  const grave = { ...double, name: "close-all", fresh: true };
  const all = [...things, { kind: "action", name: grave.name, file: "", made: grave }];
  let since: Date | undefined = new Date();
  const project = () => ({ name: "x", things: all, notes: [] });
  const app = createServer({
    machine,
    project,
    page: () => undefined,
    dev: false,
    whoAsks: async () => ({
      who: "ana",
      since,
    }),
  });
  const press = async () => {
    const headers = { "content-type": "application/json" };
    return app.request("/api/actions/close-all", { method: "POST", headers, body: `{"n":2}` });
  };
  const said = async () => (await (await press()).json()).error?.code;
  since = new Date(Date.now() - 660_000);
  expect(await said()).toBe("sign_in.again");
  since = undefined;
  expect(await said()).toBe("sign_in.again");
  since = new Date();
  expect(await said()).not.toBe("sign_in.again");
});

test("other programs read what there is: only what that person may, and only what the key is for", async () => {
  const boss = { ...double, name: "close-shop", roles: ["admin"] };
  const all = [...things, { kind: "action", name: boss.name, file: "", made: boss }];
  let sender: Sender = { who: "ana" };
  const seen: string[][] = [];
  const app = createServer({
    machine,
    project: () => ({ name: "x", things: all, notes: [] }),
    page: () => undefined,
    whoAsks: async () => sender,
    mcp: async (_, { offers }) => (seen.push(offers.map(({ name }) => name)), new Response("ok")),
    dev: false,
  });
  const said = await (await app.request("/api/openapi.json")).json();
  expect(Object.keys(said.paths)).toEqual([
    "/api/actions/guess",
    "/api/actions/lend",
    "/api/agents/post",
    "/api/actions/double",
    "/api/actions/add",
    "/api/actions/note",
    "/api/models/thought",
    "/api/models/answer",
    "/api/calls/{id}",
  ]);
  const { schema } = said.paths["/api/actions/add"].post.requestBody.content["application/json"];
  expect(schema.required).toEqual(["n", "label"]);
  const mcp = () =>
    app.request("/mcp", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
  sender = { who: "ana", agent: "till", actions: ["add", "list-thought"] };
  expect((await mcp()).status).toBe(200);
  expect(seen).toEqual([["add", "thought"]]);
  // Only while one develops, a program needs no key.
  sender = { who: "guest:1" };
  expect((await mcp()).status).toBe(401);
});

test("a company calls: believed only when signed, and the same letter counts once", async () => {
  const bring = (body: string, length = body.length) =>
    live.request("/api/webhooks/bill", {
      method: "POST",
      headers: { "x-length": String(length) },
      body,
    });
  const json = JSON.stringify({ id: "a", euros: 5 });
  expect((await bring(json, 1)).status).toBe(403);
  expect((await bring('{"id":"a"}')).status).toBe(400);
  expect((await bring('{"id":')).status).toBe(400);
  const all = await Promise.all([bring(json), bring(json), bring("id=b&euros=7")]);
  expect(all.map(({ status }) => status)).toEqual([200, 200, 200]);
  await expect.poll(() => paid.length).toBe(2);
  expect(paid).toContainEqual({ id: "a", euros: 5, who: null });
  expect(paid).toContainEqual({ id: "b", euros: 7, who: null });
  expect(all[0]!.headers.get("set-cookie")).toBeNull();
  expect((await bring("a".repeat(1_000_001))).status).toBe(413);
  expect((await live.request("/api/webhooks/double", { method: "POST" })).status).toBe(404);
});

const guessAs = async (cookie: string, address = "1.1.1.1") =>
  (await send("/api/actions/guess", {}, { cookie }, { "x-forwarded-for": `9.9.9.9, ${address}` }))
    .status;
test("too often is refused: for a person, and for all guests of one address", async () => {
  const guests = await Promise.all([1, 2, 3, 4].map((n) => guessAs(`guest:${n}`)));
  expect(guests.toSorted()).toEqual([200, 200, 200, 429]);
  expect(await guessAs("guest:5", "2.2.2.2")).toBe(200);
  const house = ["2001:db8:0:7::1", "2001:db8:0:7:a:b:c:d", "2001:db8:0:7:1::", "2001:db8:0:7::2"];
  const same = await Promise.all(house.map((address, n) => guessAs(`guest:six${n}`, address)));
  expect(same.toSorted()).toEqual([200, 200, 200, 429]);
  expect(await guessAs("guest:seven", "2001:db8:0:8::1")).toBe(200);
  expect(await guessAs("guest:eight", "2.2.2.3, 10.0.0.9")).toBe(200);
  expect(await guessAs("cleo")).toBe(200);
});

const guessFrom = async (remoteAddress: string, told: number) => {
  const headers = {
    "content-type": "application/json",
    cookie: `guest:${told}`,
    "x-forwarded-for": `3.3.3.${told}`,
  };
  const asked = new Request("http://it/api/actions/guess", { method: "POST", headers, body: "{}" });
  return (await live.fetch(asked, { incoming: { socket: { remoteAddress } } })).status;
};
test("who reaches us without a server in front can't write themselves an address", async () => {
  const far = await Promise.all([1, 2, 3, 4].map((told) => guessFrom("8.8.8.8", told)));
  expect(far.toSorted()).toEqual([200, 200, 200, 429]);
  const near = await Promise.all([1, 2, 3, 4].map((told) => guessFrom("::ffff:172.18.0.2", told)));
  expect(near).toEqual([200, 200, 200, 200]);
});
