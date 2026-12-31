import { afterAll, beforeAll, expect, test } from "vitest";
import {
  action,
  asProject,
  createMachine,
  field,
  forget,
  model,
  undo,
  type Machine,
} from "../src/index.ts";
import { startPostgres } from "./postgres.ts";

const album = model({ name: "album", fields: { title: field.text() } });
const fields = { text: field.text(), album: field.link(album).optional() };
const receipt = model({ name: "receipt", fields, forGood: true });

let work: () => Promise<unknown> = async () => undefined;
const anything = action({ name: "anything", execute: () => work() });
let machine: Machine;
let database: Awaited<ReturnType<typeof startPostgres>>;
let last = "";
async function as<T>(who: string, does: () => Promise<T>): Promise<T> {
  work = does;
  const { id } = await machine.start(anything, null, { who });
  const { output, trouble, status } = await machine.settled(id);
  if (status === "failed") throw new Error(trouble ?? "");
  last = id;
  return output as T;
}
beforeAll(async () => {
  database = await startPostgres();
  machine = await createMachine({ database: database.url, find: () => anything });
  await machine.apply([album, receipt]);
  machine.work();
}, 60_000);
afterAll(async () => {
  await machine.close();
  await database.stop();
});

test("nobody changes or removes what is written for good, by no way", async () => {
  const one = await as("ana", () => album.create({ title: "Summer" }));
  const paper = await as("ana", () => receipt.create({ text: "12 euros", album: one.id }));
  const call = last;
  const stays = "What is written for good stays as it is.";
  const tries: (() => Promise<unknown>)[] = [
    () => receipt.change(paper.id, { text: "2 euros" }),
    () => receipt.remove(paper.id),
    () => asProject(() => receipt.change(paper.id, { text: "2 euros" })),
  ];
  for (const way of tries) await expect(as("ana", way)).rejects.toThrow(stays);
  await expect(as("ana", () => undo(call))).rejects.toThrow();
  await expect(as("ana", () => album.remove(one.id))).rejects.toThrow();
  expect((await as("ana", () => receipt.list())).map(({ text }) => text)).toEqual(["12 euros"]);
});

test("forgetting somebody leaves it, and takes the rest", async () => {
  await as("bo", () => receipt.create({ text: "7 euros" }));
  await as("bo", () => album.create({ title: "Winter" }));
  await as("bo", () => forget("bo"));
  expect(await as("bo", () => receipt.count())).toBe(1);
  expect(await as("bo", () => album.count())).toBe(0);
});

test("a model that no longer says so lets go", async () => {
  const loose = model({ name: "receipt", fields });
  await machine.apply([album, loose]);
  const { id } = await as("ana", () => loose.create({ text: "again" }));
  expect((await as("ana", () => loose.change(id, { text: "changed" }))).text).toBe("changed");
});
