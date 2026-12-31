import { asProject, undo } from "@sdk-e/sawhorse-core";
import { afterAll, beforeAll, expect, test } from "vitest";
import { payment, refund } from "../src/index.ts";
import { add, amountOf, priceOf } from "../src/price.ts";
import { company, plugIn } from "./company.ts";
import { build, sessionIn, until, type Shop } from "./house.ts";

let shop: Shop;
let bank: Awaited<ReturnType<typeof company>>;
beforeAll(async () => {
  bank = await company();
  shop = await build({ provider: plugIn(bank.url) });
});
afterAll(async () => {
  await shop.machine.close();
  bank.close();
});
const paid = async (price = "29 EUR") => {
  const { output } = await shop.press("buy", { thing: "Handbook", price });
  const { url } = output as { url: string };
  bank.pay(sessionIn(await shop.visit(url)));
  const id = url.split("/").at(-1)!;
  await shop.visit(`/api/money/back/${id}`);
  return id;
};
const back = (id: string, price?: string) => shop.press("give-back", { id, price }, null);
const kept = (id: string) => shop.run(() => asProject(() => payment.get(id)));
const ended = (id: string, who: string | null = "ana") =>
  until(async () => {
    const all = await shop.run(
      () =>
        who
          ? refund.list({ where: { payment: id } })
          : asProject(() => refund.list({ where: { payment: id } })),
      who,
    );
    return all.length > 0 && all.every((one: { status: string }) => one.status !== "asked") && all;
  });
const sent = (id: string) =>
  [...bank.refunds.values()].filter(({ charge }) => charge === `ch-${id}-0`);

test("a part goes back, then the rest, and never more than came", async () => {
  const id = await paid();
  expect((await back(id, "9.50 EUR")).status).toBe("done");
  expect((await back(id, "19.51 EUR")).output).toMatchObject({ code: "money.too_much" });
  expect((await back(id, "5 USD")).output).toMatchObject({ code: "invalid_input" });
  expect((await back(id)).output).toMatchObject({ price: "19.50 EUR" });
  expect((await back(id)).output).toMatchObject({ code: "conflict" });
  expect(await ended(id)).toHaveLength(2);
  expect(
    sent(id)
      .map(({ amount }) => amount)
      .toSorted(),
  ).toEqual([1950, 950]);
  expect(await kept(id)).toMatchObject({ status: "paid", refunded: "29 EUR" });
  expect(await shop.run(() => refund.list({ where: { payment: id } }), "ben")).toEqual([]);
});

test("of two at once that are too much together, one happens", async () => {
  const id = await paid();
  const both = await Promise.all([back(id, "20 EUR"), back(id, "20 EUR")]);
  expect(both.filter(({ status }) => status === "done")).toHaveLength(1);
  await ended(id);
  expect(sent(id)).toHaveLength(1);
});

test("an answer that gets lost pays back once", async () => {
  const id = await paid();
  bank.state.lose = 2;
  await back(id);
  await ended(id);
  expect(sent(id)).toHaveLength(1);
});

test("what the company refuses can be asked for again", async () => {
  const id = await paid();
  bank.state.refuses = true;
  await back(id);
  expect(await ended(id)).toMatchObject([{ status: "failed" }]);
  bank.state.refuses = false;
  expect(await kept(id)).toMatchObject({ refunded: "0 EUR" });
  expect((await back(id)).status).toBe("done");
});

test("a refund isn't taken back, and what wasn't paid has none", async () => {
  const id = await paid();
  bank.state.lose = 2; // so it is still on its way
  const { id: call } = await back(id);
  await expect(shop.run(() => asProject(() => undo(call)))).rejects.toMatchObject({
    code: "conflict",
  });
  await ended(id);
  await expect(shop.run(() => asProject(() => undo(call)))).rejects.toMatchObject({
    code: "conflict",
  });
  const { output } = await shop.press("buy", { thing: "Tea", price: "3 EUR" });
  expect((await back((output as { url: string }).url.split("/").at(-1)!)).output).toMatchObject({
    code: "conflict",
  });
});

test("prices are read and written without losing a cent", () => {
  for (const price of [
    "19.90 EUR",
    "19 EUR",
    "0.05 EUR",
    "-3.10 EUR",
    "1900 JPY",
    "1.005 KWD",
    "90071992547409.91 EUR",
  ])
    expect(priceOf(amountOf(price))).toBe(price);
  expect(add("0.10 EUR", "0.20 EUR", "-0.30 EUR")).toBe("0 EUR");
});
