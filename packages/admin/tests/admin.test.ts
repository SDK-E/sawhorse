import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { signIn, type AskAs } from "sawhorse/test";
import { afterAll, beforeAll, expect, test } from "vitest";

const OURS = join(import.meta.dirname, "..");
const FILES = {
  "package.json": `{ "type": "module" }`,
  "sawhorse.config.ts": `import { admin } from "@sdk-e/sawhorse-admin";
import { config } from "sawhorse";
const now = "update sawhorse.call set due = now() where name = 'sweep' and status = 'queued'";
const never = "delete from sawhorse.call where name = 'wind' and status = 'queued'";
const clock = { name: "clock", begin: ({ machine }) => ({ answer: async ({ url }) => Response.json(await machine.rows(url.endsWith("now") ? now : never)) }) };
export default config({ name: "Reading room", auth: { apiKeys: true },
  addOns: [clock, admin({ roles: ["admin", "keeper"], readErrors: true, prices: { "stand-in": { read: 1, written: 1 } } })] });`,
  "src/models/book.ts": `import { field, model } from "sawhorse";
export const book = model({ name: "book", fields: { title: field.text(), pages: field.number(), shelf: field.text().optional() }, read: "everybody", write: "role:admin" });
export const note = model({ name: "note", fields: { text: field.text() } });
export const loan = model({ name: "loan", fields: { days: field.number() }, read: ["own", ["role:admin", "signed-in"]], write: [["own", "role:admin"]] });`,
  "src/models/reading.ts": `import { field, model } from "sawhorse";
export const reading = model({ name: "reading", fields: { warm: field.number() }, history: false });`,
  "src/actions/all.ts": `import { action, z } from "sawhorse";
import { note } from "../models/book.ts";
import { reading } from "../models/reading.ts";
export const measure = action({ name: "measure", inputSchema: reading.pick("warm"), execute: reading.create });
export const writeNote = action({ name: "write-note", inputSchema: note.pick("text"), execute: note.create });
Object.assign(writeNote, { page: { label: "Notes", href: "/admin/notes" } });
export const lose = action({ name: "lose", inputSchema: z.object({ name: z.string() }), execute: ({ name }) => { throw new (class extends Error {})(name); } });
export const refuse = action({ name: "refuse", inputSchema: z.object({ name: z.string() }), execute: async ({ name }) => { const { SawhorseError } = await import("sawhorse"); throw new SawhorseError("room.full", name + " has no chair."); } });`,
  "src/jobs/all.ts": `import { existsSync } from "node:fs";
import { job, SawhorseError } from "sawhorse";
export const sweep = job({ name: "sweep", schedule: "every minute", execute: () => { if (existsSync("dust")) throw new SawhorseError("too.dusty", "Ann's room"); } });
export const wind = job({ name: "wind", schedule: "every day at 4:00", execute: () => undefined });`,
  "src/listeners/all.ts": `import { listener, SawhorseError } from "sawhorse";
import { note } from "../models/book.ts";
export const shelve = listener({ name: "shelve", on: note.created(), execute: ({ record }) => { if (record.text.startsWith("lost")) throw new SawhorseError(record.text.replace(" ", "."), record.text); } });`,
  "src/agents/reader.ts": `import { agent } from "sawhorse";
export const reader = agent({ name: "reader", instructions: "Read." });`,
};
const project = mkdtempSync(join(tmpdir(), "admin-"));
let running: ChildProcess;
let url: string;
let ada: AskAs;
let kim: AskAs;
let bob: AskAs;

const told = async (who: AskAs): Promise<string[]> =>
  (await said(who("/api/models/notification")))
    .filter(({ kind }: any) => kind === "faults")
    .map(({ title, text }: any) => `${title}. ${text}`);
/** How many calls of this name have ended. */
const over = async (name: string): Promise<number> =>
  (await said(ada(`/api/admin/calls?name=${name}`))).filter(({ ended }: any) => ended).length;
const WAIT = { timeout: 20_000, interval: 100 };
const freePort = (): Promise<number> =>
  new Promise((go) => {
    const server = createServer().listen(0, () => {
      const { port } = server.address() as AddressInfo;
      server.close(() => go(port));
    });
  });
/** Somebody who isn't signed in, with what they send along. */
const asking =
  (headers = {}): AskAs =>
  (path, body) =>
    fetch(url + path, {
      headers: { ...headers, "content-type": "application/json" },
      ...(body !== undefined && { method: "POST", body: JSON.stringify(body) }),
    });
const said = async (answer: Promise<Response>) => (await answer).json();
const act = (who: AskAs, name: string, input: object) => said(who(`/api/actions/${name}`, input));

beforeAll(async () => {
  const tsc = createRequire(import.meta.resolve("@sdk-e/sawhorse-maker/package.json"));
  const compiler = join(dirname(tsc.resolve("typescript/package.json")), "bin/tsc");
  execFileSync(process.execPath, [compiler, "-p", "tsconfig.build.json"], { cwd: OURS });
  for (const [file, text] of Object.entries(FILES)) {
    mkdirSync(dirname(join(project, file)), { recursive: true });
    writeFileSync(join(project, file), text);
  }
  mkdirSync(join(project, "node_modules/@sdk-e"), { recursive: true });
  symlinkSync(OURS, join(project, "node_modules/@sdk-e/sawhorse-admin"));
  for (const name of ["react", "react-dom", "sawhorse"])
    symlinkSync(join(OURS, "node_modules", name), join(project, "node_modules", name));
  const args = [
    join(OURS, "node_modules/sawhorse/dist/cli.js"),
    "dev",
    "--port",
    `${await freePort()}`,
  ];
  running = spawn(process.execPath, args, { cwd: project });
  // What it says when it can't begin is the reason to give, not a wait.
  let trouble = "";
  running.stderr!.on("data", (text) => (trouble += text));
  url = await new Promise((go, no) => {
    running.on("exit", () => no(new Error(trouble)));
    running.stdout!.on("data", (text) => {
      const at = /http:\S+?:\d+/.exec(`${text}`)?.[0];
      if (at) go(at);
    });
  });
  ada = await signIn(url, "ada@room.example", "admin");
  kim = await signIn(url, "kim@room.example", "keeper");
  bob = await signIn(url, "bob@room.example");
}, 60_000);
afterAll(() => {
  running.kill();
  rmSync(project, { recursive: true, force: true });
});

test("a person without the role, a guest and a key get nothing", async () => {
  await act(ada, "admin-write", { "-model": "book", title: "Whales", pages: 600 });
  const [{ id }] = await said(ada("/api/models/book"));
  const { key } = await said(
    ada("/api/auth/api-key/create", {
      name: "till",
      metadata: { actions: ["write-note", "list-book"] },
    }),
  );
  expect(key).toBeTruthy();
  const [guest, withKey] = [asking(), asking({ authorization: `Bearer ${key}` })];
  const reads = [
    "about",
    "find/book?text=w",
    `history/book/${id}`,
    "calls",
    "calls?state=failed",
    "calls/1",
    "agents",
    "jobs",
    "nothing",
  ];
  const writes = [
    ["admin-write", { "-model": "book", "-id": id, pages: 1 }],
    ["admin-remove", { model: "book", id }],
    ["admin-take-back", { call: "1" }],
  ] as const;
  for (const [who, status] of [
    [bob, 403],
    [guest, 401],
    [withKey, 403],
  ] as const) {
    for (const path of reads) {
      const answer = await who(`/api/admin/${path}`);
      expect([path, answer.status]).toEqual([path, status]);
      expect(Object.keys(await answer.json())).toEqual(["error"]);
    }
    expect((await who("/api/admin/errors/1", {})).status).toBe(status);
    for (const [name, input] of writes)
      expect((await who(`/api/actions/${name}`, input)).status).toBeGreaterThan(400);
  }
  expect(await said(ada("/api/models/book"))).toMatchObject([{ title: "Whales", pages: 600 }]);
});

test("rules that only count together are read together", async () => {
  const { things } = await said(ada("/api/admin/about"));
  const { writes, rules } = things.find(({ name }: any) => name === "loan");
  expect(writes).toBeFalsy(); // only her own, so not every record
  expect(rules).toContain("role:admin");
});

test("what an add-on brings stands in the menu, after our own pages", async () => {
  const { menu } = await said(ada("/api/admin/about"));
  expect(menu.map(({ href }: any) => href)).toEqual([
    "/admin",
    "/admin/data",
    "/admin/actions",
    "/admin/jobs",
    "/admin/people",
    "/admin/agents",
    "/admin/notes",
  ]);
});

test("whoever gets in sees no more than elsewhere", async () => {
  await act(bob, "write-note", { text: "Bob's own words" });
  const [note] = await said(bob("/api/models/note"));
  expect(await said(ada("/api/admin/find/note?text=words"))).toEqual([]);
  expect((await ada(`/api/admin/history/note/${note.id}`)).status).toBe(404);
  await act(ada, "admin-write", { "-model": "note", "-id": note.id, text: "mine" });
  await act(ada, "admin-remove", { model: "note", id: note.id });
  expect(await said(bob("/api/models/note"))).toEqual([note]);
  await bob("/api/actions/refuse", { name: "Bob" });
  await bob("/api/actions/lose", { name: "Bob" });
  const calls = JSON.stringify(await said(ada("/api/admin/calls")));
  expect(calls).not.toMatch(/own words|chair/);
  expect(calls).toContain('"by":"bob@room.example"');
  expect(JSON.stringify(await said(kim("/api/admin/calls")))).not.toContain("@room.example");
  const failed = await said(ada("/api/admin/calls?state=failed"));
  expect(failed.map(({ code, trouble }: any) => [code, trouble])).toEqual(
    expect.arrayContaining([
      ["room.full", null],
      ["unexpected", null],
    ]),
  );
});

test("reading the error of somebody else is written down", async () => {
  const failed = await said(ada("/api/admin/calls?state=failed"));
  const { id } = failed.find(({ code }: any) => code === "room.full");
  expect(await said(kim(`/api/admin/errors/${id}`, {}))).toEqual({ trouble: "Bob has no chair." });
  const [last] = await said(kim("/api/admin/calls?name=admin-read-error"));
  const { calls } = await said(kim(`/api/admin/calls/${last.id}`));
  expect(calls[0]).toMatchObject({ by: "You", input: { call: id } });
  expect((await said(kim(`/api/admin/calls/${id}`))).calls[0]).toMatchObject({
    input: null,
    trouble: null,
  });
});

test("writing has the rights of whoever writes, stands in the history and can be taken back", async () => {
  const moss = { "-model": "book", title: "Moss", pages: 90, shelf: "top" };
  expect((await act(kim, "admin-write", moss)).error).toBeTruthy();
  expect((await act(ada, "admin-write", { ...moss, owner: "kim" })).error).toBeTruthy();
  const { output: book } = await act(ada, "admin-write", moss);
  await act(ada, "admin-write", { ...moss, "-id": book.id, pages: 91, shelf: null });
  expect(await said(ada("/api/admin/find/book?text=mos"))).toEqual([book.id]);
  const [change] = await said(ada(`/api/admin/history/book/${book.id}`));
  expect(change).toMatchObject({
    by: "You",
    made: false,
    before: { pages: 90, shelf: "top" },
    after: { pages: 91, shelf: null },
  });
  await act(ada, "admin-take-back", { call: change.call });
  expect((await said(ada("/api/models/book"))).find(({ id }: any) => id === book.id).pages).toBe(
    90,
  );
});

test("what keeps no history says so, and isn't taken back", async () => {
  const { output: one } = await act(ada, "measure", { warm: 21 });
  const [last] = await said(ada("/api/admin/calls?name=measure"));
  const { changes } = await said(ada(`/api/admin/calls/${last.id}`));
  expect(changes).toMatchObject([{ model: "reading", record: "" }]);
  expect(await said(ada(`/api/admin/history/reading/${one.id}`))).toEqual([]);
  const { error } = await act(ada, "admin-take-back", { call: last.id });
  expect(error.message).toContain("history");
});

test("tokens of an agent are counted, and cost what the owner says", async () => {
  await bob("/api/agents/reader", { message: "Hello", thread: "one" });
  for (let i = 0; i < 100; i++) {
    const [reader] = await said(ada("/api/admin/agents"));
    if (reader.model === "stand-in") {
      expect(reader).toMatchObject({ name: "reader", runs: 1, failed: 0 });
      expect(reader.cost).toBeCloseTo((reader.read + reader.written) / 1e6);
      return;
    }
    await new Promise((go) => setTimeout(go, 50));
  }
  expect.unreachable("The agent never answered.");
});

test("a job that fails is told once for each fault, and once when it works again", async () => {
  const jobs = async () => said(ada("/api/admin/jobs"));
  const sweep = async () => (await jobs()).find(({ id }: any) => id === "sweep");
  /** Its time comes, and it ran. */
  const pass = async (status: string) => {
    const { call } = await sweep();
    await ada("/api/clock/now");
    await expect.poll(sweep, WAIT).toMatchObject({ status, late: false });
    await expect.poll(async () => (await sweep()).call, WAIT).not.toBe(call);
  };
  const [fails, works] = [
    "Sweep fails. Error: too.dusty. You hear of it again once it works.",
    "Sweep works again. It ran to its end.",
  ];
  await pass("done");
  const { good } = await sweep();
  expect(good).toBeTruthy();
  writeFileSync(join(project, "dust"), "");
  await pass("failed");
  await expect.poll(() => told(kim), WAIT).toEqual([fails]);
  const [notice] = await said(kim("/api/models/notification"));
  await act(kim, "read-notifications", { ids: [notice.id] });
  await pass("failed");
  await pass("failed");
  expect(await sweep()).toMatchObject({ code: "too.dusty", good });
  rmSync(join(project, "dust"));
  await pass("done");
  await expect.poll(() => told(ada), WAIT).toEqual([works]); // it took the place of the one she hadn't read
  await pass("done");
  const calls = await said(ada("/api/admin/calls?name=admin-tell-fault"));
  expect(calls).toHaveLength(2);
  expect(await told(bob)).toEqual([]);
  expect((await bob("/api/actions/admin-tell-fault", { id: calls[0].id })).status).toBe(404);
}, 40_000);

test("a job whose time nobody set is overdue", async () => {
  const wind = async () =>
    (await said(ada("/api/admin/jobs"))).find(({ id }: any) => id === "wind");
  expect(await wind()).toMatchObject({ status: null, late: false });
  await ada("/api/clock/never");
  expect(await wind()).toMatchObject({ late: true, next: null });
});

test("a listener that failed for good is told once for each error, with nothing of what went in", async () => {
  const before = await told(kim);
  for (const text of ["lost key", "fine", "lost key", "lost lamp"])
    await act(bob, "write-note", { text });
  // Two of the job, and one for each of the two errors.
  await expect.poll(() => over("admin-tell-fault"), WAIT).toBe(4);
  await expect.poll(() => over("shelve"), WAIT).toBeGreaterThanOrEqual(4);
  expect(await over("admin-tell-fault")).toBe(4);
  const [last, ...others] = (await told(kim)).filter((one) => !before.includes(one));
  expect(others).toEqual([]); // the second took the place of the first
  expect(last).toMatch(/^Shelve fails\. Error: lost\.(key|lamp)\. You hear of it again if/);
});
