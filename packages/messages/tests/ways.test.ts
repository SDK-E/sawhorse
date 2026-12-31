import { action } from "@sdk-e/sawhorse-core";
import { afterEach, expect, test } from "vitest";
import { notify, type Way } from "../src/index.ts";
import { build, livesAt, some, until, type House } from "./house.ts";

type Telling = Parameters<Way["execute"]>[0];
let house: House;
afterEach(() => house?.close());
const told: Telling[] = [];
let isGone = false;
/** A way of the project: text messages. */
const sms: Way = {
  kind: "way",
  name: "sms",
  execute: async (telling) => {
    if (isGone) return false;
    told.push(telling);
  },
};
const start = async (more: Parameters<typeof build>[1] = {}) => {
  told.length = 0;
  isGone = false;
  house = await build({ ways: () => [sms] }, more);
};

test("a way of the project comes before mail; an address that is gone is forgotten", async () => {
  await start();
  await livesAt(house, "ana", "sms", "+33 1");
  await livesAt(house, "ana", "pigeon", "the roof"); // nobody brings this way any more
  await house.run(null, () => notify("ana", { title: "Late", url: "/loans/1" }));
  expect(await until(() => told[0])).toMatchObject({ to: "+33 1", title: "Late", url: "/loans/1" });
  expect(told[0]!.key).toBeTruthy();
  expect(house.mails).toEqual([]);
  isGone = true;
  await house.run(null, () => notify("ana", { title: "Later" }));
  expect((await some(() => house.mails))[0]!.subject).toBe("Later");
  isGone = false;
  await house.run(null, () => notify("ana", { title: "Latest" }));
  await until(() => house.mails.length === 2);
  expect(told).toHaveLength(1);
});

test("a code is given for a way that is there, and for no other", async () => {
  await start();
  const { output } = await house.press("ana", "connect-notifications", { channel: "sms" });
  expect(output).toMatch(/^connect-.{16}$/);
  for (const channel of ["fax", "push"])
    expect((await house.press("ana", "connect-notifications", { channel })).status).toBe("failed");
});

test("a question that began in a conversation is asked there", async () => {
  const answer = action({
    name: "answer-message",
    execute: (_: { channel: string; thread: string }, context) =>
      context.approval("sellIt", { price: 40 }),
  });
  await start({ more: [answer] });
  const heard = { channel: "sms", thread: "t-1", text: "sell" };
  const { id } = await house.machine.start(answer, heard, { who: "ana" });
  const { question, thread, text } = await until(() => told[0]);
  expect({ thread, text }).toEqual({ thread: "t-1", text: "Price: 40" });
  await house.machine.answer(question!, true, { who: "ana" });
  expect((await house.machine.settled(id)).output).toBe(true);
  expect(house.mails).toEqual([]);
});
