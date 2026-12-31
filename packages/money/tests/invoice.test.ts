import { asProject, forget } from "@sdk-e/sawhorse-core";
import { afterAll, beforeAll, expect, test } from "vitest";
import { checkout, invoice, refundPayment, type CheckoutOptions } from "../src/index.ts";
import { company, plugIn } from "./company.ts";
import { build, sessionIn, until, type Shop } from "./house.ts";

let shop: Shop;
let bank: Awaited<ReturnType<typeof company>>;
beforeAll(async () => {
  bank = await company();
  const invoices = { seller: "Mill & Sons\n1 River Road", prefix: "M-", language: "de" };
  shop = await build({ provider: plugIn(bank.url), invoices });
});
afterAll(async () => {
  await shop.machine.close();
  bank.close();
});
const sell = (what: Omit<CheckoutOptions, "title">) =>
  shop.run(() => checkout({ title: "Desk", ...what }), "ana");
const pay = async (id: string) => {
  bank.pay(sessionIn(await shop.visit(`/api/money/pay/${id}`)));
  await shop.visit(`/api/money/back/${id}`);
};
/** The invoices of a payment, the first one first. */
const papers = (id: string, many: number) =>
  until(async () => {
    const all = await shop.run(() =>
      asProject(() => invoice.list({ where: { payment: id }, order: "number" })),
    );
    return all.length === many && all;
  });
const giveBack = (id: string, price?: `${number} EUR`) =>
  shop.run(() => refundPayment(id, price ? { price } : {}));
const count = (number: string) => Number(number.split("-").at(-1));

test("what is paid gets its invoice, with the tax for each rate", async () => {
  const lines = [
    { title: "Desk", price: "120 EUR", tax: 20 },
    { title: "Book", price: "10.55 EUR", quantity: 3, tax: 5.5 },
    { title: "Welcome", price: "-20 EUR", tax: 20 },
  ] as const;
  const { id, price } = await sell({ lines, buyer: "Ana <Lee>", note: "Thank you" });
  expect(price).toBe("131.65 EUR");
  await pay(id);
  const [one] = await papers(id, 1);
  expect(one).toMatchObject({ price, buyer: "Ana <Lee>", seller: "Mill & Sons\n1 River Road" });
  expect(one.number).toMatch(/^M-\d{4}-\d{4}$/);
  expect(one.taxes).toEqual([
    { rate: 20, price: "100 EUR", tax: "16.67 EUR" },
    { rate: 5.5, price: "31.65 EUR", tax: "1.65 EUR" },
  ]);
  const page = async (who: string) =>
    (await shop.visit(`/api/money/invoice/${one.id}`, undefined, who)).text();
  expect(await page("ana")).toContain("Ana &lt;Lee&gt;");
  expect(await page("ana")).toContain("131,65");
  await expect(page("ben")).rejects.toMatchObject({ code: "not_found" });
});

test("tax on top of the prices, and an invoice before the money", async () => {
  const lines = [{ title: "Hour", price: "33.33 EUR", quantity: 1.5, tax: 20 }] as const;
  const { id, price } = await sell({ lines, taxOnTop: true, invoice: "now" });
  expect(price).toBe("60 EUR");
  const [one] = await papers(id, 1);
  expect(one.taxes).toEqual([{ rate: 20, price: "60 EUR", tax: "10 EUR" }]);
  await pay(id);
  await giveBack(id, "6 EUR");
  await papers(id, 2);
});

test("what goes back in parts comes out to the cent at each rate", async () => {
  const lines = [
    { title: "A", price: "9.99 EUR", tax: 20 },
    { title: "B", price: "5.01 EUR", tax: 5.5 },
    { title: "C", price: "0.07 EUR", tax: 0 },
  ] as const;
  const { id } = await sell({ lines });
  await pay(id);
  await Promise.all([giveBack(id, "3.33 EUR"), giveBack(id, "4.44 EUR")]);
  await papers(id, 3);
  await giveBack(id);
  const [first, ...back] = await papers(id, 4);
  expect(back.every((one: typeof first) => one.corrects === first.number)).toBe(true);
  for (const [n, rate] of first.taxes.entries())
    for (const what of ["price", "tax"] as const) {
      const cents = back.map((one: typeof first) =>
        Math.round(parseFloat(one.taxes[n][what]) * 100),
      );
      const sum = cents.reduce((all: number, one: number) => all + one, 0);
      expect(sum + Math.round(parseFloat(rate[what]) * 100)).toBe(0);
    }
});

test("many at once: no number is missing and none is there twice", async () => {
  const ids = await Promise.all(
    Array.from({ length: 12 }, () => sell({ price: "12 EUR", tax: 20, invoice: "now" })),
  );
  await Promise.all(ids.map(({ id }) => papers(id, 1)));
  const all = await shop.run(() => asProject(() => invoice.list({ order: "number" })));
  const numbers = all.map(({ number }: { number: string }) => count(number));
  expect(numbers).toEqual(numbers.map((_: number, n: number) => n + 1));
});

test("an invoice is never changed, removed or forgotten", async () => {
  const { id } = await sell({ price: "12 EUR", invoice: "now", buyer: "Ana" });
  const [one] = await papers(id, 1);
  const no = (what: () => Promise<unknown>) =>
    expect(shop.run(() => asProject(what))).rejects.toThrow();
  await no(() => invoice.change(one.id, { price: "1 EUR" }));
  await no(() => invoice.remove(one.id));
  await shop.run(() => forget("ana"), "ana");
  expect((await papers(id, 1))[0]).toMatchObject({ buyer: "Ana" });
});
