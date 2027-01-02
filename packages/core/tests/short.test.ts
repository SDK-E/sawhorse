import { afterAll, beforeAll, expect, expectTypeOf, test, vi } from "vitest";
import { z } from "zod";
import {
  action,
  asProject,
  createMachine,
  ensure,
  ensureAllowed,
  ensureFound,
  ensureValid,
  field,
  model,
  requireUser,
  type Machine,
} from "../src/index.ts";
import { startPostgres } from "./postgres.ts";

/** The short ways: one record, all of them, and refusals in a line. */
const bed = model({
  name: "bed",
  read: "everybody",
  write: "everybody",
  fields: { title: field.text(), sun: field.number().default(1), where: field.text().optional() },
});
const plant = model({
  name: "plant",
  read: "everybody",
  write: "everybody",
  fields: { title: field.text(), bed: field.link("bed") },
});

let work: () => Promise<unknown> = async () => undefined;
const anything = action({ name: "anything", execute: () => work() });
let machine: Machine;
let stop: () => unknown;
const run = async <T>(does: () => Promise<T>, who: string | null = "ana"): Promise<T> => {
  let failure: unknown;
  work = () =>
    does().catch((error) => {
      failure = error;
      throw error;
    });
  const { id } = await machine.start(anything, {}, { who });
  const call = await machine.settled(id);
  if (failure) throw failure;
  return call.output as T;
};

beforeAll(async () => {
  const place = await startPostgres();
  stop = place.stop;
  machine = await createMachine({ database: place.url, find: () => anything });
  await machine.apply([bed, plant]);
  machine.work();
  await run(async () => {
    const north = await bed.create({ title: "North", sun: 2 });
    await plant.create({ title: "Basil", bed: north.id });
  });
  await run(() => bed.create({ title: "South", sun: 9, where: "behind the house" }));
}, 60_000);
afterAll(async () => {
  await machine?.close();
  await stop?.();
});

test("the first that fits, or nothing", async () => {
  expect(await run(async () => (await bed.first({ title: "North" }))?.sun)).toBe(2);
  expect(await run(async () => (await bed.first())?.title)).toBe("South");
  expect(await run(async () => (await bed.first({}, { order: "sun" }))?.title)).toBe("North");
  expect(await run(async () => (await bed.first({ sun: { above: 20 } })) ?? "none")).toBe("none");
  expect(await run(async () => (await plant.first({}, { with: { bed: true } }))?.bed?.title)).toBe(
    "North",
  );
});

test("a condition without a value is no condition, and would bring any record", async () => {
  const title = [].at(0) as string | undefined;
  // @ts-expect-error It may have no value, and the types say so before anything runs.
  const ask = () => bed.first({ title });
  await expect(run(ask)).rejects.toThrow('a value for "title"');
});

test("whoever writes it as for a list hears how it goes", async () => {
  // The model of beds has a field of that name, so there it is a field.
  expect(await run(async () => (await bed.first({ where: "behind the house" }))?.title)).toBe(
    "South",
  );
  const wrongly = { where: { title: "Basil" } } as object;
  await expect(run(() => plant.first(wrongly))).rejects.toThrow("plant.first({ owner: who }");
  await expect(run(() => plant.all({ order: "title" } as object))).rejects.toThrow("plant.all(");
});

test("all of them, with a word when they are many", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  expect(await run(async () => (await bed.all({}, { order: "title" })).length)).toBe(2);
  expect(warn).not.toHaveBeenCalled();
  await run(async () => {
    const { id } = ensureFound(await bed.first());
    await Promise.all(
      Array.from({ length: 1100 }, (_, n) => plant.create({ title: `${n}`, bed: id })),
    );
  });
  for (let twice = 0; twice < 2; twice++)
    expect(await run(async () => (await plant.all()).length)).toBe(1101);
  expect(warn.mock.calls.map(String)).toEqual([
    expect.stringMatching(/1101 records of the model "plant" at once \(.*short\.test\.ts:\d+\)/),
  ]);
  warn.mockRestore();
});

const wrongEnd = () => ensureValid(false, "to", "It ends before it begins.");
test("a refusal says what is wrong, and a page knows what it is", async () => {
  await expect(run(async () => ensure(false, "All are taken."))).rejects.toMatchObject({
    code: "conflict",
    message: "All are taken.",
  });
  await expect(run(async () => ensureFound(undefined))).rejects.toMatchObject({
    code: "not_found",
  });
  expect(ensureFound(0)).toBe(0);
  await expect(run(async () => ensureAllowed(null))).rejects.toMatchObject({ code: "forbidden" });
  expect(wrongEnd).toThrow(
    expect.objectContaining({
      code: "invalid_input",
      details: [{ path: ["to"], message: "It ends before it begins." }],
    }),
  );
});

test("who is signed in, and nobody else", async () => {
  expect(await run(async () => requireUser())).toBe("ana");
  await expect(run(async () => requireUser(), "guest:1")).rejects.toThrow("Sign in first.");
  await expect(run(() => asProject(async () => requireUser()))).rejects.toThrow("asProject");
});

test("an action begins with the fields of another, and the types know them", () => {
  const name = "book";
  const inputSchema = z.object({ room: z.string(), day: z.string().default("today") });
  const book = action({ name, inputSchema, execute: ({ day }) => day });
  const move = action({
    name: "move",
    inputSchema: book.inputSchema.extend({ id: z.string() }),
    execute: ({ id, room, day }) => [id, room, day],
  });
  expectTypeOf(move.execute).parameter(0).toEqualTypeOf<Record<"id" | "room" | "day", string>>();
  expect(Object.keys(move.inputSchema.shape)).toEqual(["room", "day", "id"]);
});
