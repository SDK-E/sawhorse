import { afterAll, beforeAll, expect, test } from "vitest";
import {
  action,
  createMachine,
  field,
  model,
  reminder,
  type Action,
  type Machine,
} from "../src/index.ts";
import { momentOf } from "../src/reminder.ts";
import { startPostgres } from "./postgres.ts";

/** What is said once for each record, so long before or after its date. */
const HOUR = 3_600_000;
const inHours = (hours: number) => new Date(Date.now() + hours * HOUR).toISOString();
const visit = model({
  name: "visit",
  read: "everybody",
  write: "everybody",
  fields: {
    who: field.text(),
    starts: field.time().optional(),
    day: field.date().optional(),
    isOff: field.boolean(),
  },
});

const said: string[] = [];
const before = reminder({
  name: "before-visit",
  model: visit,
  date: "starts",
  before: ["1 day", "1 hour"],
  where: { isOff: false },
  execute: ({ record, when }) => void said.push(`${record.who} ${when} before`),
});
const thanks = reminder({
  name: "thanks",
  model: visit,
  date: "day",
  after: "1 day",
  at: "0:00",
  timeZone: "Pacific/Kiritimati",
  execute: ({ record }) => void said.push(`thanks ${record.who}`),
});
/** A day where it begins first. */
const there = (days: number) =>
  Temporal.Now.plainDateISO("Pacific/Kiritimati").add({ days }).toString();
const say = (...given: Parameters<typeof momentOf>) => momentOf(...given).toISOString();

let work: () => Promise<unknown> = async () => undefined;
const anything = action({ name: "anything", execute: () => work() });
let machine: Machine;
let stop: () => unknown;
const run = async <T>(does: () => Promise<T>): Promise<T> => {
  work = does;
  const call = await machine.settled((await machine.start(anything, {}, { who: "ana" })).id);
  if (call.status !== "done") throw new Error(call.trouble ?? "");
  return call.output as T;
};
/** As its hour comes. */
const hour = async (one: Action) =>
  (await machine.settled((await machine.start(one, null, { who: null })).id)).output;
const calls = async (name: string) =>
  (await machine.list({ limit: 200 })).filter((call) => call.name === name && call.input !== null);
const isOpen = ({ status }: { status: string }) => status === "running";
const settled = async (name: string) => {
  await expect.poll(async () => (await calls(name)).filter(isOpen)).toEqual([]);
  return said.splice(0).toSorted();
};

beforeAll(async () => {
  const place = await startPostgres();
  stop = place.stop;
  const all: Action[] = [before, thanks, anything];
  machine = await createMachine({
    database: place.url,
    find: (name) => all.find((one) => one.name === name),
  });
  await machine.apply([visit, before, thanks]);
  machine.work();
}, 60_000);
afterAll(async () => {
  await machine.close();
  await stop();
});

test("it comes once at its time, also when it is looked for again", async () => {
  await run(async () => {
    await visit.create({ who: "Soon", starts: inHours(1.0006) });
    await visit.create({ who: "Later", starts: inHours(5) });
    await visit.create({ who: "Never" });
  });
  await expect.poll(async () => (await calls("before-visit")).length).toBeGreaterThan(3);
  await hour(before);
  await hour(before);
  await expect.poll(() => said, { timeout: 6000 }).toEqual(["Soon 1 hour before"]);
  await hour(before);
  expect(await settled("before-visit")).toEqual(["Soon 1 hour before"]);
});

test("it moves with the date, and stays away when the record no longer fits", async () => {
  const [moved, off] = await run(async () => [
    await visit.create({ who: "Moved", starts: inHours(1.0006) }),
    await visit.create({ who: "Off", starts: inHours(1.0006) }),
  ]);
  await run(async () => {
    await visit.change(moved!.id, { starts: inHours(1.001) });
    await visit.change(off!.id, { isOff: true });
  });
  await expect.poll(() => said, { timeout: 8000 }).toEqual(["Moved 1 hour before"]);
  await settled("before-visit");
  const given = (await calls("before-visit")).map(({ output }) => output);
  expect(given).toContain("moved");
  expect(given).toContain("no longer");
});

test("a day has its hour where the clock hangs, and what was over before it was written down stays quiet", async () => {
  await run(() => visit.create({ who: "Old", day: there(-20) }));
  await run(() => visit.create({ who: "Yesterday", day: there(-1) }));
  await hour(thanks);
  expect(await settled("thanks")).toEqual([]);
});

test("what can’t be is said at once", () => {
  const rest = { name: "odd", model: visit, execute: () => null };
  expect(() => reminder({ ...rest, date: "day" })).toThrow('at: "9:00"');
  expect(() => reminder({ ...rest, date: "who" })).toThrow("neither a date nor a time");
  expect(() => reminder({ ...rest, date: "starts", before: "soon" as never })).toThrow('"1 day"');
  expect(() => reminder({ ...rest, date: "day", at: "25:00" })).toThrow("no hour");
  expect(() => reminder({ ...rest, date: "day", at: "9:00", timeZone: "Mars" })).toThrow("Mars");
});

test("a day before is the same hour the day before, also when the clocks change", () => {
  const day = { minutes: -1440 };
  expect(say("2027-03-29", day, "9:00", "Europe/Paris")).toBe("2027-03-28T07:00:00.000Z");
  expect(say("2027-03-28", day, "9:00", "Europe/Paris")).toBe("2027-03-27T08:00:00.000Z");
  const noon = "2027-03-28T10:00:00Z";
  expect(say(noon, day, undefined, "Europe/Paris")).toBe("2027-03-27T11:00:00.000Z");
  expect(say(noon, { minutes: -45 }, undefined, "UTC")).toBe("2027-03-28T09:15:00.000Z");
});
