import { createHash } from "node:crypto";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import {
  action,
  createMachine,
  field,
  job,
  listener,
  model,
  start,
  workflow,
  type Action,
  type Call,
  type Machine,
} from "../src/index.ts";
import { nextOf } from "../src/happens.ts";
import { tables } from "../src/tables.ts";
import { livesIn } from "../src/zone.ts";
import { startPostgres } from "./postgres.ts";

const wait = (ms: number) => new Promise((go) => setTimeout(go, ms));
const told: string[] = [];
let ticks = 0;
const repair = model({
  name: "bike-repair",
  fields: { bike: field.text(), ready: field.boolean(), seen: field.number().default(0) },
});
const all: Action[] = [
  action({ name: "bring", inputSchema: repair.pick("bike"), execute: repair.create }),
  action({
    name: "finish",
    execute: ({ id, fail }: { id: string; fail?: boolean }) =>
      repair.change(id, { ready: true }).then((done) => {
        if (fail) throw new Error("broken on purpose");
        return done;
      }),
  }),
  listener({
    name: "tell-owner",
    on: repair.changed("ready"),
    execute: ({ record, before, by }, { who }) => {
      told.push(
        `${record.bike} of ${record.owner}: ${before?.ready} to ${record.ready} by ${by}, as ${who}`,
      );
    },
  }),
  listener({
    name: "count",
    on: [repair.created(), repair.changed()],
    execute: ({ record }) => repair.change(record.id, { seen: record.seen + 1 }),
  }),
  workflow({ name: "long", execute: async (_, { sleep }) => sleep("rest", 60_000) }),
  action({
    name: "begin",
    execute: async ({ fail }: { fail?: boolean }) => {
      const id = await start(
        all.find(({ name }) => name === "long")!,
        null,
      );
      if (fail) throw new Error("broken on purpose");
      return id;
    },
  }),
  job({
    name: "tick",
    schedule: "every hour",
    execute: () => wait(200).then(() => (ticks += 1)),
  }),
];
const of = (name: string) => all.find((one) => one.name === name)!;

const places: [string, () => Promise<{ url: string; stop: () => void | Promise<void> }>][] = [
  ["inside the process", async () => ({ url: "memory:", stop: () => {} })],
  ["on a server", startPostgres],
];
// oxlint-disable-next-line max-lines-per-function
describe.each(places)("what happens by itself, %s", (_place, begin) => {
  let machine: Machine;
  let stop: () => void | Promise<void>;
  const run = async (name: string, input: unknown, who = "ana") =>
    machine.settled((await machine.start(of(name), input, { who })).id);
  const calls = (name: string) =>
    machine.rows<Call & { due: Date }>("select * from sawhorse.call where name = $1 order by id", [
      name,
    ]);
  beforeAll(async () => {
    const place = await begin();
    stop = place.stop;
    told.length = 0;
    ticks = 0;
    machine = await createMachine({ database: place.url, find: of });
    await machine.apply([repair, ...all]);
    machine.work();
  }, 60_000);
  afterAll(async () => {
    await machine.close();
    await stop();
  });

  test("a listener is told of its field, once, as the project, and not of what it did itself", async () => {
    const { id } = (await run("bring", { bike: "Gazelle" })).output as { id: string };
    await run("finish", { id });
    await run("finish", { id });
    await run("finish", { id, fail: true });
    await expect.poll(() => told.length, { timeout: 8000 }).toBe(1);
    await wait(200);
    expect(told).toEqual(["Gazelle of ana: false to true by ana, as null"]);
    const counted = await calls("count");
    expect(counted.map(({ status }) => status)).toEqual(counted.map(() => "done"));
    const [row] = await machine.rows<{ seen: number }>(
      "select seen from bike_repair where id = $1",
      [id],
    );
    expect(row?.seen).toBeGreaterThan(0);
  });

  test("what is started goes on by itself, in the same name, or not at all when the rest failed", async () => {
    expect((await run("begin", {})).status).toBe("done");
    expect((await run("begin", { fail: true })).status).toBe("failed");
    const long = await calls("long");
    expect(long.map(({ who }) => who)).toEqual(["ana"]);
  });

  test("a job runs once at its time, whoever says so, and then the next time stands", async () => {
    await Promise.all([machine.apply([repair, ...all]), machine.apply([repair, ...all])]);
    const [first, ...none] = await calls("tick");
    expect(none).toEqual([]);
    expect(first!.due.getTime() - Date.now()).toBeLessThanOrEqual(3_600_000);
    // A day goes by in which nothing ran.
    await machine.rows("update sawhorse.call set due = due - interval '1 day' where name = 'tick'");
    await expect.poll(async () => (await calls("tick"))[0]?.status, { timeout: 8000 }).toBe("done");
    const after = await calls("tick");
    expect([ticks, after.map(({ status }) => status)]).toEqual([1, ["done", "queued"]]);
    expect(after[1]!.due.getTime()).toBeGreaterThan(Date.now());
  });
});

const at = (schedule: string, timeZone?: string) => () =>
  job({ name: "x", schedule, ...(timeZone && { timeZone }), execute: () => {} });

test("a time is said in words, and what is no time is told when it is written", async () => {
  for (const good of [
    "every day at 8:00",
    "every monday and friday at 9:30",
    "every weekday at 07:00",
    "every 15 minutes",
    "every hour",
    "0 8 1 * *",
  ])
    expect(at(good)).not.toThrow();
  for (const bad of [
    "every 7 minutes",
    "every someday at 8:00",
    "every day at 25:00",
    "tomorrow",
    "* * * * * *",
  ])
    expect(at(bad)).toThrow("is no time");
  expect(at("every day at 8:00", "Paris")).toThrow("is no time");
});

test("what databases already have is never changed: something new is another text at the end", () => {
  expect(createHash("sha256").update(tables[0]!).digest("hex").slice(0, 16)).toBe(
    "af81f4b62f579fd0",
  );
});

test("a job without a time zone takes the one of the project, also when it is said afterwards", () => {
  const made = job({ name: "morning", schedule: "every day at 8:00", execute: () => {} });
  const there = job({
    name: "tokyo",
    schedule: "every day at 8:00",
    timeZone: "Asia/Tokyo",
    execute: () => {},
  });
  const winter = new Date("2027-01-02T00:00:00Z");
  expect(nextOf(made, winter).toISOString()).toBe("2027-01-02T08:00:00.000Z");
  livesIn("Europe/Paris");
  try {
    expect(nextOf(made, winter).toISOString()).toBe("2027-01-02T07:00:00.000Z");
    expect(nextOf(made, new Date("2027-07-01T00:00:00Z")).toISOString()).toBe(
      "2027-07-01T06:00:00.000Z",
    );
    expect(nextOf(there, winter).toISOString()).toBe("2027-01-02T23:00:00.000Z");
  } finally {
    livesIn("UTC");
  }
  expect(() => livesIn("Paris")).toThrow("Paris");
});

/** Every time a job is due between two moments. */
function runs(schedule: string, timeZone: string, from: string, to: string): string[] {
  const made = job({ name: "night", schedule, timeZone, execute: () => {} });
  const times: string[] = [];
  let due = nextOf(made, new Date(from));
  while (due < new Date(to)) {
    times.push(due.toISOString().slice(0, 16));
    due = nextOf(made, due);
  }
  return times;
}

test("in the two nights the clocks change a job runs once, and what runs by the minute goes on", () => {
  // Paris has no 2:30 on 28 March: it runs at 3:00, when the missing hour is over. The next night it is 2:30 again.
  expect(
    runs("every day at 2:30", "Europe/Paris", "2027-03-27T12:00Z", "2027-03-29T12:00Z"),
  ).toEqual(["2027-03-28T01:00", "2027-03-29T00:30"]);
  // On 31 October it has two: the first one counts.
  expect(
    runs("every day at 2:30", "Europe/Paris", "2027-10-30T12:00Z", "2027-11-01T12:00Z"),
  ).toEqual(["2027-10-31T00:30", "2027-11-01T01:30"]);
  const york = "America/New_York";
  expect(runs("every day at 2:30", york, "2027-03-14T00:00Z", "2027-03-15T00:00Z")).toEqual([
    "2027-03-14T07:00",
  ]);
  expect(runs("every day at 1:30", york, "2027-11-07T00:00Z", "2027-11-08T00:00Z")).toEqual([
    "2027-11-07T05:30",
  ]);
  const half = "every 30 minutes";
  expect(runs(half, "Europe/Paris", "2027-03-28T00:00Z", "2027-03-28T02:01Z")).toHaveLength(4);
  expect(runs(half, "Europe/Paris", "2027-10-30T23:30Z", "2027-10-31T02:01Z")).toHaveLength(5);
});
