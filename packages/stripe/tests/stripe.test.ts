import { checkProvider } from "@sdk-e/sawhorse-money/check";
import Stripe from "stripe";
import { beforeEach, expect, test } from "vitest";
import { stripe } from "../src/index.ts";
import { theirs } from "./theirs.ts";

process.env["STRIPE_SECRET_KEY"] = "no-key";
process.env["STRIPE_WEBHOOK_SECRET"] = "no-secret";
let there: ReturnType<typeof theirs>;
let it: ReturnType<typeof stripe>;
beforeEach(() => {
  there = theirs();
  it = stripe(there.options);
});
const five = { amount: 500, currency: "EUR" };
const bill = { id: "p1", title: "Tea", back: "https://a.example/b", keep: true, ...five };
const both = <T>(work: () => Promise<T>) => Promise.all([work(), work()]);
const CARD = "cus_1 pm_1";

test("it holds what every payment company has to hold", () =>
  checkProvider({ provider: it, pay: there.pay, moved: there.moved, to: "acct_1" }));

test("what was paid on a page comes with the card and the day the money is there", async () => {
  const { session } = await it.open(bill, "p1-0");
  there.pay(session);
  expect(await it.read(session)).toEqual({
    status: "paid",
    charge: "pi_1",
    method: CARD,
    ...five,
    arrives: "2027-01-15T08:00:00.000Z",
  });
  const once = await it.open({ ...bill, keep: false }, "p2-0");
  there.pay(once.session);
  expect(await it.read(once.session)).not.toHaveProperty("method");
});

const allowed = async (ways?: ("bank" | "card")[]) => {
  await it.open({ ...bill, ways }, `w-${ways}`);
  const sent = there.books.sessions.at(-1)!["allowed_payment_method_types"];
  return sent && Object.values(sent as Record<string, string>);
};
test("a page can be held to bank accounts, and otherwise takes what is switched on", async () => {
  expect(await allowed(["bank"])).toEqual(expect.arrayContaining(["sepa_debit", "ideal"]));
  expect(await allowed(["bank"])).not.toContain("card");
  expect(await allowed(["card"])).toEqual(["card"]);
  expect(await allowed()).toBe(undefined);
});

test("nothing moves twice either once they forgot the key", async () => {
  for (let day = 0; day < 2; day++) {
    expect(await it.charge!(CARD, bill, "p1-1")).toEqual({ session: "pi_1" });
    expect(await it.refund("pi_1", { ...five, amount: 200 }, "r1")).toBe(true);
    expect(await it.payOut("acct_1", { ...five, amount: 300 }, "o1")).toBe(true);
    there.aDayLater();
  }
  expect(there.moved()).toEqual({ taken: 500, given: 500 });
});

test("two programs that do it at the same moment do it once", async () => {
  await both(() => it.charge!(CARD, bill, "p1-1"));
  await both(() => it.refund("pi_1", { ...five, amount: 200 }, "r1"));
  await both(() => it.payOut("acct_1", { ...five, amount: 300 }, "o1"));
  expect(there.moved()).toEqual({ taken: 500, given: 500 });
});

test("a no, a bank that wants a yes, and nobody knows are three things", async () => {
  const comes = async (card: typeof there.state.card) => {
    there.state.card = card;
    return it.read((await it.charge!(CARD, bill, card)).session);
  };
  expect(await comes("refused")).toEqual({ status: "expired", why: "refused" });
  expect(await comes("confirm")).toEqual({ status: "expired", why: "confirm" });
  expect(await comes("gone")).toEqual({ status: "expired", why: "refused" });
  there.state.down = true;
  await expect(it.charge!(CARD, bill, "x")).rejects.toThrow();
  await expect(it.refund("pi_1", five, "x")).rejects.toThrow();
  await expect(it.payOut("acct_1", five, "x")).rejects.toThrow();
});

test("Stripe counts some currencies otherwise than their coins say", async () => {
  for (const [currency, amount, sent] of [
    ["ISK", 500, "50000"],
    ["JPY", 500, "500"],
  ] as const) {
    const { session } = await it.open({ ...bill, currency, amount }, currency);
    expect(there.books.sessions.at(-1)!["line_items"][0].price_data.unit_amount).toBe(sent);
    there.pay(session);
    expect(await it.read(session)).toMatchObject({ currency, amount });
  }
});

test("only a notice they signed counts", async () => {
  const body = JSON.stringify({ object: "event", data: { object: { id: "cs_1" } } });
  const signed = (secret: string) =>
    new Headers({
      "stripe-signature": Stripe.webhooks.generateTestHeaderString({ payload: body, secret }),
    });
  expect(await it.verify({ body, headers: signed("no-secret") })).toBe(true);
  expect(await it.verify({ body, headers: signed("another") })).toBe(false);
  expect(it.about(JSON.parse(body))).toBe("cs_1");
});
