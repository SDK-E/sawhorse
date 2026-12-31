import { afterAll, beforeAll, expect, test } from "vitest";
import {
  action,
  asProject,
  createMachine,
  field,
  model,
  sql,
  undo,
  type Machine,
} from "../src/index.ts";
import { startPostgres } from "./postgres.ts";

const shelf = model({ name: "book-shelf", write: "role:keeper", fields: { name: field.text() } });
const book = model({
  name: "old-book",
  read: ["own", "sql:published"],
  write: ["own", "with:shelf"],
  fields: { name: field.text(), published: field.boolean(), shelf: field.link(shelf).optional() },
});

let work: () => Promise<unknown> = async () => undefined;
const anything = action({ name: "anything", execute: () => work() });
let machine: Machine;
async function as<T>(who: string | null, does: () => Promise<T>): Promise<T> {
  work = does;
  const { id } = await machine.start(anything, null, { who });
  const { output, trouble, status } = await machine.settled(id);
  if (status === "failed") throw new Error(trouble ?? "");
  return output as T;
}

let stop: () => Promise<void> | void;
beforeAll(async () => {
  const place = await startPostgres();
  stop = place.stop;
  machine = await createMachine({ database: place.url, find: () => anything });
  await machine.apply([book, shelf]);
  machine.work();
}, 60_000);
afterAll(async () => {
  await machine.close();
  await stop();
});

test("who changed what, the newest first, also after a month", async () => {
  const { id } = await as("ana", () => book.create({ name: "A secret name" }));
  await as("ana", () => book.change(id, { name: "Beans", published: true }));
  await as(null, () => asProject(() => book.change(id, { name: "Peas" })));
  const all = await as("ana", () => book.history(id));
  expect(all).toMatchObject([
    { by: null, action: "anything", before: { name: "Beans" }, after: { name: "Peas" } },
    { by: "ana", before: { name: "A secret name", published: false }, after: { name: "Beans" } },
    { by: "ana", before: null, after: { name: "A secret name", owner: "ana" } },
  ]);
  expect(Object.keys(all[0]!.after!)).toEqual(["name"]);
  expect(Date.parse(all[0]!.at)).toBeGreaterThan(Date.now() - 60_000);
  await machine.rows("select sawhorse.tidy('0 seconds')");
  expect(await machine.read({ who: "ana" }, () => book.history(id))).toEqual(all);
});

test("who may only read it learns nothing of what it was, not even in SQL", async () => {
  const { id } = await as("ana", () => book.create({ name: "A secret name" }));
  await as("ana", () => book.change(id, { name: "Beans", published: true }));
  expect(await as("bo", () => book.get(id))).toMatchObject({ name: "Beans" });
  await expect(as("bo", () => book.history(id))).rejects.toThrow("There is no such old-book");
  const looks = () => sql("select * from sawhorse.history where record = $1", [id]);
  expect(await as("bo", looks)).toEqual([]);
  expect(await as("ana", looks)).toHaveLength(2);
  await expect(as("bo", () => sql("select * from sawhorse.change"))).rejects.toThrow("denied");
});

test("one that was removed and came back has that in it too", async () => {
  const { id } = await as("ana", () => book.create({ name: "Beans" }));
  await as("ana", () => book.remove(id));
  const [last] = await machine.list({ limit: 1 });
  await as("ana", () => undo(last!.id));
  const all = await as("ana", () => book.history(id));
  expect(all.map(({ before, after }) => [before?.name, after?.name])).toEqual([
    [undefined, "Beans"],
    ["Beans", undefined],
    [undefined, "Beans"],
  ]);
});

test("a rule that asks another record holds here too", async () => {
  const [mine, theirs] = await as(null, () =>
    asProject(async () => [
      await shelf.create({ name: "Mine", owner: "bo" }),
      await shelf.create({ name: "Theirs", owner: "cy" }),
    ]),
  );
  const put = (one: { id: string }) =>
    as(null, () => asProject(() => book.create({ name: "Peas", shelf: one.id, owner: "ana" })));
  const [here, there] = [await put(mine!), await put(theirs!)];
  expect(await as("bo", () => book.history(here.id))).toHaveLength(1);
  await expect(as("bo", () => book.history(there.id))).rejects.toThrow("There is no such");
});
