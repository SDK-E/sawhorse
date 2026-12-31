import { asProject, undo } from "@sdk-e/sawhorse-core";
import { afterAll, beforeAll, expect, test } from "vitest";
import { earn, earning, payment, payout } from "../src/index.ts";
import { company, plugIn } from "./company.ts";
import { build, sessionIn, until, type Shop } from "./house.ts";

let shop: Shop;
let bank: Awaited<ReturnType<typeof company>>;
beforeAll(async () => {
  bank = await company();
  const provider = plugIn(bank.url);
  shop = await build({ provider, payouts: provider });
});
afterAll(async () => {
  await shop.machine.close();
  bank.close();
});
const give = (who: string, ...prices: `${number} EUR`[]) =>
  shop.press(
    "earn-many",
    prices.map((price) => ({ who, price })),
    null,
  );
const send = (who: string) => shop.press("withdraw", { who }, null);
const arrived = (who: string) =>
  [...bank.payouts.values()]
    .filter(({ to }) => to === `account-${who}`)
    .map(({ amount }) => amount);
const ended = (who: string) =>
  until(async () => {
    const [last] = await shop.run(() => payout.list({ where: { who } }), who);
    return last?.status !== "asked" && last;
  });

test("all that is free goes out together, once, and each sees their own", async () => {
  await give("ann", "10.10 EUR", "20.20 EUR", "-0.30 EUR");
  await give("bob", "5 EUR");
  const both = await Promise.all([send("ann"), send("ann")]);
  expect(both.filter(({ output }) => output)).toHaveLength(1);
  expect(await ended("ann")).toMatchObject({ status: "done", price: "30 EUR" });
  expect(arrived("ann")).toEqual([3000]);
  expect(arrived("bob")).toEqual([]);
  expect(await shop.run(() => earning.count(), "bob")).toBe(1);
  await give("ann", "-3 EUR");
  expect((await send("ann")).output).toBeNull();
});

test("money that hasn't arrived isn't sent, nor what waits for its day", async () => {
  bank.state.arrives = new Date(Date.now() + 2 * 86_400_000).toISOString();
  const { output } = await shop.press("buy", { thing: "Lamp", price: "40 EUR" });
  const { url } = output as { url: string };
  const id = url.split("/").at(-1)!;
  const theirs = () => shop.run(() => earn({ who: "cat", price: "30 EUR", payment: id }));
  await expect(theirs()).rejects.toMatchObject({ code: "conflict" });
  bank.pay(sessionIn(await shop.visit(url)));
  await shop.visit(`/api/money/back/${id}`);
  expect((await shop.run(() => asProject(() => payment.get(id)))).arrives).toBeTruthy();
  expect(await theirs()).toMatchObject({
    free: expect.stringContaining(bank.state.arrives.slice(0, 19)),
  });
  await shop.run(() => earn({ who: "cat", price: "1 EUR", free: new Date(Date.now() + 9000) }));
  expect((await send("cat")).output).toBeNull();
});

test("an answer that gets lost sends it once, and what is refused can go again", async () => {
  await give("dov", "7 EUR");
  bank.state.lose = 2;
  await send("dov");
  await ended("dov");
  expect(arrived("dov")).toEqual([700]);
  await give("eli", "8 EUR");
  bank.state.refuses = true;
  await send("eli");
  expect(await ended("eli")).toMatchObject({ status: "failed" });
  bank.state.refuses = false;
  expect((await send("eli")).output).toMatchObject({ price: "8 EUR" });
  await until(() => arrived("eli").length === 1);
});

test("a payout isn't taken back", async () => {
  await give("fay", "7 EUR");
  bank.state.lose = 2;
  const { id } = await send("fay");
  await expect(shop.run(() => asProject(() => undo(id)))).rejects.toMatchObject({
    code: "conflict",
  });
  await ended("fay");
  await expect(shop.run(() => asProject(() => undo(id)))).rejects.toMatchObject({
    code: "conflict",
  });
});
