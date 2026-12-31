import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { action, createMachine, field, model, type Machine } from "../src/index.ts";
import { startPostgres } from "./postgres.ts";

const fields = {
  room: field.text().optional(),
  starts: field.time(),
  ends: field.time().optional(),
  cancelled: field.boolean(),
  price: field.money("EUR").optional(),
};
const booking = model({
  name: "booking",
  fields,
  noOverlap: { of: ["starts", "ends"], for: "room", where: { cancelled: false } },
});

const days = { person: field.text(), day: field.date(), last: field.date() };
const kept = { of: ["day", "last"], for: "person" } as const;
const shift = model({ name: "shift", fields: days, noOverlap: kept });
const nights = model({ name: "night", fields: days, noOverlap: { ...kept, nights: true } });

let work: () => Promise<unknown> = async () => undefined;
const anything = action({ name: "anything", execute: () => work() });
let machine: Machine;
async function as<T>(who: string, does: () => Promise<T>): Promise<T> {
  work = does;
  const { id } = await machine.start(anything, null, { who });
  const { output, trouble, status } = await machine.settled(id);
  if (status === "failed") throw new Error(trouble ?? "");
  return output as T;
}
const at = (hour: number) => `2027-01-04T${String(hour).padStart(2, "0")}:00:00Z`;
const book = (who: string, room: string, from: number, to?: number) =>
  as(who, () => booking.create({ room, starts: at(from), ...(to && { ends: at(to) }) }));

const places: [string, () => Promise<{ url: string; stop: () => void | Promise<void> }>][] = [
  ["inside the process", async () => ({ url: "memory:", stop: () => {} })],
  ["on a server", startPostgres],
];
describe.each(places)("never at the same time, %s", (_place, start) => {
  let stop: () => void | Promise<void>;
  beforeAll(async () => {
    const place = await start();
    stop = place.stop;
    machine = await createMachine({ database: place.url, find: () => anything });
    await machine.apply([booking]);
    machine.work();
  }, 60_000);
  afterAll(async () => {
    await machine.close();
    await stop();
  });

  test("of twenty who want the same hour, one gets it, whoever owns the other", async () => {
    const all = await Promise.allSettled(
      Array.from({ length: 20 }, (_, n) => book(`n${n}`, "blue", 9 + (n % 2), 11)),
    );
    expect(all.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
    const no = all.find(({ status }) => status === "rejected") as PromiseRejectedResult;
    expect(no.reason.message).toBe("That time is taken.");
  });

  test("one begins when the other ends, elsewhere is free, and so is what was cancelled", async () => {
    await book("ana", "red", 9, 10);
    const next = await book("bo", "red", 10, 11);
    await book("bo", "green", 9, 11);
    await expect(book("ana", "red", 10)).rejects.toThrow("taken");
    await as("bo", () => booking.change(next.id, { cancelled: true }));
    await book("ana", "red", 10);
    await expect(book("bo", "red", 20, 21)).rejects.toThrow("taken");
    await expect(as("bo", () => booking.change(next.id, { cancelled: false }))).rejects.toThrow(
      "taken",
    );
  });

  test("it ends after it begins", async () => {
    await expect(book("ana", "attic", 9, 9)).rejects.toThrow("end after it begins");
  });

  test("the rule may change, and what breaks it already is said", async () => {
    await machine.apply([model({ name: "booking", fields })]);
    await book("bo", "red", 9, 10);
    await expect(machine.apply([booking])).rejects.toThrow("Nothing was changed");
    await expect(
      machine.apply([model({ name: "booking", fields, noOverlap: { of: ["starts", "room"] } })]),
    ).rejects.toThrow("noOverlap is of two fields");
  });
});

test("days are taken with the last one, nights without it", async () => {
  machine = await createMachine({ database: "memory:", find: () => anything });
  await machine.apply([shift, nights]);
  machine.work();
  const stay = (where: typeof shift, day: string, last: string) =>
    as("ana", () => where.create({ person: "ana", day, last }));
  await stay(shift, "2027-05-01", "2027-05-01");
  await expect(stay(shift, "2027-05-01", "2027-05-02")).rejects.toThrow("taken");
  await stay(shift, "2027-05-02", "2027-05-03");
  await stay(nights, "2027-05-01", "2027-05-03");
  await stay(nights, "2027-05-03", "2027-05-04");
  await expect(stay(nights, "2027-05-06", "2027-05-06")).rejects.toThrow("end after it begins");
  await machine.close();
});

const read = (value: number, currency = "EUR") => field.money(currency).safeParse(value).success;
test("money knows its currency, and no half cents", () => {
  expect(booking.fields.at(-1)).toMatchObject({ type: "money", currency: "EUR", optional: true });
  expect([0.29, 12.35, 1_000_000.07].map((one) => read(one))).toEqual([true, true, true]);
  expect([read(12.345), read(5.5, "JPY"), read(5.555, "TND"), read(5.5555, "currency")]).toEqual([
    false,
    false,
    true,
    true,
  ]);
});

test("two models of a project each keep to their own", async () => {
  machine = await createMachine({ database: "memory:", find: () => anything });
  await machine.apply([booking, shift]);
  machine.work();
  const works = () => shift.create({ person: "ana", day: "2027-01-04", last: "2027-01-05" });
  await as("ana", works);
  await expect(as("ana", works)).rejects.toThrow("taken");
  await book("ana", "blue", 9, 11);
  await expect(book("ana", "blue", 10, 12)).rejects.toThrow("taken");
  await machine.close();
});
