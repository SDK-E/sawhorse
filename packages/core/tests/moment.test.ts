import { afterAll, beforeAll, expect, test } from "vitest";
import {
  action,
  createMachine,
  field,
  job,
  listener,
  model,
  reminder,
  type Action,
  type Machine,
} from "../src/index.ts";
import { asKept, asMoment } from "../src/moment.ts";
import { startPostgres } from "./postgres.ts";

const room = model({ name: "room", fields: { name: field.text(), opened: field.time() } });
const lesson = model({
  name: "lesson",
  fields: { room: field.link("room"), starts: field.time(), note: field.text().optional() },
});
const told: unknown[] = [];
const ran: string[] = [];
const hears = listener({
  name: "hears",
  on: [lesson.created(), lesson.changed("starts")],
  execute: ({ record, before }) => void told.push([record.starts, before?.starts, record.note]),
});
const morning = job({
  name: "morning",
  schedule: "every day at 7:00",
  execute: (_, { due }) => void ran.push(due),
});
const soon = reminder({
  name: "soon",
  model: lesson,
  date: "starts",
  before: "1 hour",
  execute: () => null,
});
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

beforeAll(async () => {
  const place = await startPostgres();
  stop = place.stop;
  const all: Action[] = [hears, morning, soon, anything];
  machine = await createMachine({
    database: place.url,
    find: (name) => all.find((one) => one.name === name),
  });
  await machine.apply([room, lesson, hears, morning, soon]);
  machine.work();
}, 60_000);
afterAll(async () => {
  await machine.close();
  await stop();
});

const AT = new Date(Math.ceil(Date.now() / 3_600_000) * 3_600_000 + 7_200_000).toISOString();
const LATER = new Date(Date.parse(AT) + 120).toISOString();
/** What looks like a time and is only text stays as somebody wrote it. */
const NOTE = "2027-01-05T18:00:00+00:00";

test("a time comes back as JavaScript writes it, wherever a record comes from", async () => {
  await run(async () => {
    const { id } = await room.create({ name: "Sol", opened: AT });
    const made = await lesson.create({ room: id, starts: AT, note: NOTE });
    expect([made.starts, made.note]).toEqual([AT, NOTE]);
    expect(made.created).toMatch(/^\S{19}\.\d{3,6}Z$/);
    const [one] = await lesson.list({ where: { starts: AT }, with: { room: true } });
    expect([one!.starts, one!.room!.opened]).toEqual([AT, AT]);
    const [other] = await room.list({ with: { lessons: { of: lesson, by: "room" } } });
    expect((other as { lessons: { starts: string }[] }).lessons[0]!.starts).toBe(AT);
    expect((await lesson.change(made.id, { starts: LATER })).starts).toBe(LATER);
    const [last] = await lesson.history(made.id);
    expect([last!.before?.starts, last!.after?.starts]).toEqual([AT, LATER]);
  });
  await expect.poll(() => told.length, { timeout: 8000 }).toBe(2);
  expect(told).toContainEqual([AT, undefined, NOTE]);
  expect(told).toContainEqual([LATER, AT, NOTE]);
});

test("a reminder is remembered under its date as the versions before wrote it, so none is lost or sent twice", async () => {
  const text =
    "select key, input->>'date' as date from sawhorse.call where name = 'soon' and key like 'once %' order by id";
  const rows = () => machine.rows<{ key: string; date: string }>(text);
  const kept = expect.objectContaining({ date: `${AT.slice(0, 19)}+00:00` });
  await expect.poll(rows, { timeout: 8000 }).toContainEqual(kept);
  for (const { key } of await rows()) expect(key).toContain("+00:00 -60");
});

test("a job that is made up for knows which moment it runs for", async () => {
  await machine.rows("delete from sawhorse.call where name = 'morning'");
  await machine.rows(
    "insert into sawhorse.call (name, key, due) values ('morning', 'at 2027-01-01T07:00:00.000Z', now() - interval '1 minute')",
  );
  await expect.poll(() => ran, { timeout: 8000 }).toEqual(["2027-01-01T07:00:00.000Z"]);
  const before = Date.now();
  await machine.settled((await machine.start(morning, null, { who: null })).id);
  expect(Date.parse(ran[1]!)).toBeGreaterThan(before - 5000);
});

test.each([
  ["2027-01-05T18:00:00+00:00", "2027-01-05T18:00:00.000Z"],
  ["2027-01-05T18:00:00.12+00:00", "2027-01-05T18:00:00.120Z"],
  ["2027-01-05T18:00:00.123456+00:00", "2027-01-05T18:00:00.123456Z"],
])("%s is %s, there and back", (kept, moment) => {
  expect(asMoment(kept)).toBe(moment);
  expect(asKept(moment)).toBe(kept);
  expect(asKept(kept)).toBe(kept);
});

test("a database that lives in another time zone says the same moment", () => {
  expect(asMoment("2027-01-05T19:00:00+01:00")).toBe("2027-01-05T18:00:00.000Z");
  expect(asKept("2027-01-05")).toBe("2027-01-05");
});
