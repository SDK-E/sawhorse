import { createMachine, type Action, type Machine } from "@sdk-e/sawhorse-core";
import { createServer, fits, type Sender, type Thing } from "@sdk-e/sawhorse-core/http";
import { action, asProject, ensure, field, model, undo, z } from "sawhorse";
import { afterAll, beforeAll, expect, test } from "vitest";
import { keyFor, recordKeys } from "../src/index.ts";

const sensor = model({
  name: "heat-sensor",
  fields: { place: field.text(), full: field.boolean() },
  read: ["own", "organization"],
  write: ["own", "organization"],
  keys: true,
});
const till = model({
  name: "till",
  fields: { place: field.text() },
  read: ["own", "role:boss"],
  keys: "role:boss",
});
const quiet = model({ name: "quiet", fields: { place: field.text() } });
const reading = model({
  name: "reading",
  fields: { sensor: field.link(sensor), warm: field.number() },
  read: "with:sensor",
  write: "key:sensor",
});
const addReading = action({
  name: "add-reading",
  by: sensor,
  inputSchema: z.object({ warm: z.number(), sensor: z.string().optional() }),
  execute: ({ warm, sensor: other }, { record }) => {
    ensure(warm < 100, "No greenhouse is that warm.");
    return reading.create({ sensor: other ?? record.id, warm });
  },
});
const setUp = action({
  name: "set-up",
  inputSchema: z.object({ what: z.enum(["heat-sensor", "till", "quiet"]) }),
  execute: ({ what }) =>
    ({ "heat-sensor": sensor, till, quiet })[what].create({ place: "North" } as never) as any,
});
const takeDown = action({
  name: "take-down",
  inputSchema: z.object({ id: z.string() }),
  execute: ({ id }) => sensor.remove(id),
});
const sell = action({
  name: "sell",
  inputSchema: z.object({ id: z.string(), owner: z.string() }),
  execute: ({ id, owner }) => asProject(() => sensor.change(id, { owner })),
});
const bringBack = action({
  name: "bring-back",
  inputSchema: z.object({ id: z.string() }),
  execute: ({ id }) => undo(id),
});
const handed: string[] = [];
const many = action({
  name: "many",
  inputSchema: z.object({ id: z.string(), may: z.boolean() }),
  execute: async ({ id, may }) => {
    const made = () => keyFor(sensor, id, { name: "From the workshop" });
    handed.push(await (may ? asProject(made) : made()));
  },
});
const all = [sensor, till, quiet, reading, addReading, setUp, takeDown, sell, bringBack, many];
const things = all.map((made) => ({ kind: made.kind, name: made.name, made }) as unknown as Thing);
const find = (name: string) => things.find((one) => one.name === name)?.made as Action;

const addOn = recordKeys();
/** Roles as signing in gives them, in short. */
const ROLES = `create or replace function sawhorse.roles(who text, agent text default null) returns text[] language sql stable as $$
  select case when who like 'record:%' then sawhorse.key_roles(who, agent) when who is null then '{project}'
    when who = 'eva' then '{user,boss}' when who like 'guest:%' then '{guest}' else '{user}' end::text[] $$`;
let machine: Machine;
let fetched: (request: Request) => Promise<Response>;
let asked = 0;
beforeAll(async () => {
  machine = await createMachine({ database: "memory:", find });
  await machine.apply(all);
  await machine.rows(ROLES);
  const counted = {
    ...machine,
    rows: ((text: string, values?: unknown[]) => {
      if (text.includes("record_keys.find(")) asked += 1;
      return machine.rows(text, values);
    }) as Machine["rows"],
  };
  const host = {
    machine,
    things: () => things,
    fits: (by: Sender, ...rest: Parameters<typeof fits>) => machine.read(by, () => fits(...rest)),
  };
  const added = await addOn.begin(host as never);
  await added.ready!();
  await added.ready!(); // as at the second start
  machine.work();
  const whoAsks = async (request: Request): Promise<Sender> => {
    const address = request.headers.get("x-from") ?? undefined;
    const old = request.headers.has("x-old");
    return (
      (await addOn.asks!(request, { machine: counted, address })) ?? {
        who: request.headers.get("x-who"),
        since: new Date(Date.now() - (old ? 3_600_000 : 0)),
      }
    );
  };
  const app = createServer({
    machine,
    dev: false,
    project: () => ({ name: "greenhouse", things, notes: [] }),
    page: () => undefined,
    whoAsks,
  });
  app.onError((error) => (error as never as { toResponse: () => Response }).toResponse());
  fetched = async (request) => {
    if (!request.url.includes("/api/record-keys/")) return app.fetch(request);
    try {
      return (await added.answer!(request, () => whoAsks(request))) as Response;
    } catch (error) {
      return (error as { toResponse: () => Response }).toResponse();
    }
  };
}, 60_000);
afterAll(() => machine.close());

async function send(by: string, path: string, body?: object, more = {}): Promise<any> {
  const who = by.includes("_") ? { authorization: `Bearer ${by}` } : { "x-who": by };
  const headers = { ...who, "content-type": "application/json", ...more };
  const sent = body ? { method: "POST", body: JSON.stringify(body) } : {};
  const answer = await fetched(new Request(`http://localhost/api/${path}`, { headers, ...sent }));
  const said = (await answer.json()) as any;
  return said.error ?? said.output ?? said;
}
const call = (by: string, name: string, input: object = {}) => send(by, `actions/${name}`, input);
const made = async (what: string, who: string): Promise<string> =>
  (await call(who, "set-up", { what })).id;
const newKey = (who: string, id: string, of = "heat-sensor", more = {}) =>
  send(who, `record-keys/${of}/${id}`, { name: "First" }, more);

test("a sensor writes for itself with its own key, and not for another", async () => {
  const [id, other] = [
    await made("heat-sensor", "ana@acme"),
    await made("heat-sensor", "ana@acme"),
  ];
  const { key, start } = await newKey("ana@acme", id);
  expect(key.startsWith(start)).toBe(true);
  expect(await call(key, "add-reading", { warm: 21 })).toMatchObject({ sensor: id, warm: 21 });
  const no = await call(key, "add-reading", { warm: 20, sensor: other });
  expect(no).toMatchObject({ code: "forbidden" });
  expect(await send("ben@acme", "models/reading")).toHaveLength(1);
  expect(await send("ben@other", "models/reading")).toEqual([]);
  expect((await send(key, `record-keys/heat-sensor/${id}`)).code).toBe("not_found");
  expect((await send(key, "models/heat-sensor")).code).toBe("forbidden");
});

test("whoever may change the record looks after its keys, or whom the model names", async () => {
  const id = await made("heat-sensor", "ana@acme");
  expect(await newKey("ben@acme", id)).toHaveProperty("key");
  const shop = await made("till", "kim");
  expect(await newKey("eva", shop, "till")).toHaveProperty("key");
  const no = [
    await newKey("ben@other", id),
    await newKey("guest:x", id),
    await newKey("kim", shop, "till"),
    await newKey("kim", await made("quiet", "kim"), "quiet"),
  ];
  expect(no.map(({ code }) => code)).toEqual(Array(4).fill("not_found"));
  expect(await newKey("ana@acme", id, "heat-sensor", { "x-old": "1" })).toMatchObject({
    code: "sign_in.again",
  });
});

test("two at a time; to stop, to go on and to end count at the next call", async () => {
  const id = await made("heat-sensor", "finn");
  const at = `record-keys/heat-sensor/${id}`;
  const [one, two] = [await newKey("finn", id), await newKey("finn", id)];
  expect(await newKey("finn", id)).toMatchObject({ code: "conflict" });
  const does = async (what: string) => {
    await send("finn", at, { key: one.id, do: what });
    return (await call(one.key, "add-reading", { warm: 1 })).warm ?? "no";
  };
  const said = [await does("stop"), await does("go"), await does("end"), await does("go")];
  expect(said).toEqual(["no", 1, "no", "no"]);
  expect((await send("finn", at, { key: two.id, do: "burn" })).code).toBe("invalid_input");
  expect((await call(two.key, "add-reading", { warm: 2 })).warm).toBe(2);
  expect(await newKey("finn", id)).toHaveProperty("key");
});

test("one sees who made a key, when it was used and what it did, and never the key", async () => {
  const id = await made("heat-sensor", "gil");
  const { id: key, key: secret } = await newKey("gil", id);
  await call(secret, "add-reading", { warm: 200 });
  const keys = await send("gil", `record-keys/heat-sensor/${id}`);
  const last = { name: "add-reading", trouble: expect.stringContaining("that warm") };
  expect(keys).toMatchObject([{ id: key, by: "gil", used: expect.any(String), ended: null, last }]);
  const written = await machine.rows("select * from sawhorse.every_call");
  expect(written).toContainEqual(expect.objectContaining({ name: "make-key", who: "gil" }));
  const stored = await machine.rows("select * from record_keys.key");
  expect(JSON.stringify([keys, written, stored])).not.toContain(secret.slice(-30));
});

test("keys go with the record, also when that is taken back, and when it gets another owner", async () => {
  const [gone, moved] = [await made("heat-sensor", "ida"), await made("heat-sensor", "ida@acme")];
  const keys = [await newKey("ida", gone), await newKey("ida@acme", moved)];
  await call("ida", "take-down", { id: gone });
  await call("ida@acme", "sell", { id: moved, owner: "hal@other" });
  const text = "select id from sawhorse.every_call where name = 'take-down'";
  const [taken] = await machine.rows<{ id: string }>(text);
  await call("ida", "bring-back", { id: String(taken!.id) });
  expect(await send("ida", "models/heat-sensor")).toHaveLength(1);
  for (const { key } of keys)
    expect(await call(key, "add-reading", { warm: 3 })).toMatchObject({ code: "unauthenticated" });
  expect(await machine.rows("select * from record_keys.key where by like 'ida%'")).toEqual([]);
});

test("a key that ends by itself does", async () => {
  const id = await made("heat-sensor", "jo");
  const until = new Date(Date.now() + 400).toISOString();
  const { key } = await send("jo", `record-keys/heat-sensor/${id}`, { name: "A day", until });
  expect(await call(key, "add-reading", { warm: 4 })).toMatchObject({ warm: 4 });
  await new Promise((done) => setTimeout(done, 450));
  expect(await call(key, "add-reading", { warm: 4 })).toMatchObject({ code: "unauthenticated" });
});

test("code makes one only as the project", async () => {
  const id = await made("heat-sensor", "kay");
  await call("kay", "many", { id, may: true });
  expect(await call(handed[0]!, "add-reading", { warm: 5 })).toMatchObject({ sensor: id });
  await call("kay", "many", { id, may: false });
  expect(handed).toHaveLength(1);
});

test("a flood of wrong keys soon asks the database nothing more, and good ones still work", async () => {
  const id = await made("heat-sensor", "lou");
  const { key } = await newKey("lou", id);
  const from = { "x-from": "203.0.113.7" };
  await send(key, "actions/add-reading", { warm: 6 }, from);
  asked = 0;
  const wrong = `heat-sensor_${"x".repeat(43)}`;
  const codes = new Set<string>();
  for (let n = 0; n < 60; n++)
    codes.add((await send(wrong, "actions/add-reading", { warm: 6 }, from)).code);
  expect([...codes]).toEqual(["unauthenticated", "limit_reached"]);
  expect(asked).toBe(20);
  expect(await send(key, "actions/add-reading", { warm: 7 }, from)).toMatchObject({ warm: 7 });
});
