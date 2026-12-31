import { asProject, sql } from "@sdk-e/sawhorse-core";
import { afterAll, beforeAll, expect, test } from "vitest";
import {
  changeSubscription,
  payment,
  refund,
  subscribe,
  subscribed,
  subscription,
  type SubscribeOptions,
} from "../src/index.ts";
import { endOf } from "../src/subscription.ts";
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
const DAY = 86_400_000;
const join = (who: string, more: Partial<SubscribeOptions> = {}) =>
  shop.run(
    () => subscribe({ plan: "pro", title: "Pro", price: "9 EUR", every: "month", ...more }),
    who,
  );
const pay = async (url: string) => {
  const session = sessionIn(await shop.visit(url));
  bank.pay(session);
  await shop.visit(url.replace("/pay/", "/back/"));
  return session;
};
const look = (id: string) => shop.run(() => asProject(() => subscription.get(id)));
const has = (who: string) => shop.run(() => subscribed("pro"), who);
const paid = (id: string) =>
  shop.run(() => asProject(() => payment.count({ subscription: id, status: "paid" })));
/** As if so many days had gone by, for this subscription. */
const wait = async (id: string, days: number) => {
  const text = `update money_subscription set ${["anchor", "until", "next"].map((one) => `${one} = ${one} - $2 * interval '1 day'`)} where id = $1`;
  await shop.run(() => asProject(() => sql(text, [id, days])));
};
const renew = () => shop.press("money-renewals", null, null);
/** What somebody was told, once there is that much. */
const news = async (who: string, many: number) => {
  const all = () => shop.told.filter(({ to }) => to === who);
  await until(() => all().length >= many);
  return all();
};
/** Somebody who has paid the first month, with the card that was kept. */
const member = async (who: string) => {
  const { id, url } = await join(who);
  return { id, card: `card-${await pay(url)}` };
};

const end = (every: string, anchor: string, now: string, zone = "UTC") =>
  endOf(every, anchor, zone, now);
test("month ends, short months and the hour that summer takes", () => {
  expect(end("month", "2027-01-31T10:00:00Z", "2027-01-31T10:00:00Z")).toBe("2027-02-28T10:00:00Z");
  expect(end("month", "2027-01-31T10:00:00Z", "2027-02-28T10:00:00Z")).toBe("2027-03-31T10:00:00Z");
  expect(end("year", "2028-02-29T10:00:00Z", "2028-03-01T00:00:00Z")).toBe("2029-02-28T10:00:00Z");
  expect(end("3 months", "2027-01-15T00:00:00Z", "2027-05-01T00:00:00Z")).toBe(
    "2027-07-15T00:00:00Z",
  );
  // 23:30 in Paris on the 31st is the 31st there, whatever UTC says; and it stays 23:30 in summer.
  expect(end("month", "2027-01-31T22:30:00Z", "2027-03-01T00:00:00Z", "Europe/Paris")).toBe(
    "2027-03-31T21:30:00Z",
  );
  expect(() => end("0 days", "2027-01-31T10:00:00Z", "2027-01-31T10:00:00Z")).toThrow("write");
});

test("it begins when it is paid, and renews by itself, once", async () => {
  const { id, url } = await join("ana");
  expect(await has("ana")).toBe(false);
  await pay(url);
  expect(await has("ana")).toBe(true);
  await renew();
  expect(await paid(id)).toBe(1);
  await wait(id, 32);
  await Promise.all([renew(), renew(), renew()]);
  expect(await paid(id)).toBe(2);
  expect(await look(id)).toMatchObject({ status: "active", tries: 0 });
  expect(Date.parse((await look(id)).until)).toBeGreaterThan(Date.now() + 20 * DAY);
});

test("a renewal missed for months is charged once", async () => {
  const { id } = await member("bea");
  await wait(id, 130);
  await renew();
  await renew();
  expect(await paid(id)).toBe(2);
  expect(Date.parse((await look(id)).next)).toBeGreaterThan(Date.now());
});

test("a card that fails is tried again after days, and then it ends", async () => {
  const { id, card } = await member("cem");
  bank.state.cards[card] = "refused";
  await wait(id, 32);
  for (const days of [1, 3, 5]) {
    await renew();
    await renew();
    const { status, next } = await look(id);
    expect(status).toBe("late");
    expect(Math.round((Date.parse(next) - Date.now()) / DAY)).toBe(days);
    expect(await has("cem")).toBe(true);
    await wait(id, days);
  }
  await renew();
  expect(await look(id)).toMatchObject({ status: "ended" });
  expect(await has("cem")).toBe(false);
  const told = await news("cem", 4);
  // The link in the last message still works, with another card.
  await pay(told[3]!.url);
  expect(await look(id)).toMatchObject({ status: "active" });
  expect(await paid(id)).toBe(2);
});

test("when the bank wants a yes, nothing is charged again without the person", async () => {
  const { id, card } = await member("dan");
  bank.state.cards[card] = "confirm";
  await wait(id, 32);
  await renew();
  const [first] = await news("dan", 1);
  expect(first!.text).toContain("confirm");
  const pages = bank.pages.size;
  await wait(id, 1);
  await renew();
  expect(bank.pages.size).toBe(pages);
  await pay(first!.url);
  expect(await look(id)).toMatchObject({ status: "active", tries: 0 });
});

test("while somebody pays on a page, their card is left alone", async () => {
  const { id, card } = await member("eve");
  bank.state.cards[card] = "refused";
  await wait(id, 32);
  await renew();
  const { due } = await look(id);
  const page = sessionIn(await shop.visit(`/api/money/pay/${due}`));
  delete bank.state.cards[card];
  await wait(id, 1);
  await renew();
  expect(await paid(id)).toBe(1);
  bank.pay(page);
  await wait(id, 1);
  await renew();
  expect(bank.charges.filter((one) => one === due)).toHaveLength(1);
  expect(await paid(id)).toBe(2);
});

test("a page and a charge begun at the same moment: only one of them happens", async () => {
  const { id, card } = await member("ivy");
  bank.state.cards[card] = "refused";
  await wait(id, 32);
  await renew();
  const { due } = await look(id);
  await wait(id, 1);
  await Promise.all([
    shop.visit(`/api/money/pay/${due}`),
    renew(),
    shop.visit(`/api/money/pay/${due}`),
  ]);
  const begun = [...bank.pages.keys()].filter((key) => key.startsWith(`${due}-1`));
  expect(begun).toHaveLength(1);
});

test("a trial, once, and at its end a link to pay", async () => {
  const { id } = await join("flo", { trial: 14 });
  expect(await look(id)).toMatchObject({ status: "trial" });
  expect(await has("flo")).toBe(true);
  await wait(id, 14);
  await renew();
  const [last] = await news("flo", 1);
  await pay(last!.url);
  expect(await look(id)).toMatchObject({ status: "active" });
  await shop.run(() => changeSubscription(id, { ends: "now" }), "flo");
  expect((await join("flo", { trial: 14 })).status).toBe("starting");
});

const back = () => shop.run(() => asProject(() => refund.list({ where: { price: "9 EUR" } })));
test("one of each plan, and who changes their mind pays the last page", async () => {
  const both = await Promise.allSettled([join("gil"), join("gil")]);
  const old = both.find(({ status }) => status === "fulfilled") as PromiseFulfilledResult<any>;
  const { id, url } = await join("gil", { every: "year", price: "90 EUR" });
  await pay(url);
  await expect(join("gil")).rejects.toMatchObject({ code: "conflict" });
  // An old page is paid as well: that goes back.
  await pay(old.value.url);
  await until(async () => (await back()).length === 1);
  expect(await look(id)).toMatchObject({ status: "active", every: "year" });
});

test("ended later, it runs out; changed, it counts from the next period", async () => {
  const { id } = await member("hal");
  const change = (what: object, who = "hal") => shop.run(() => changeSubscription(id, what), who);
  await expect(change({ ends: "later" }, "ben")).rejects.toMatchObject({ code: "not_found" });
  await change({ ends: "later" });
  await change({ ends: "never", price: "99 EUR", every: "year" });
  await wait(id, 32);
  await renew();
  const [last] = await shop.run(() =>
    asProject(() => payment.list({ where: { subscription: id } })),
  );
  expect(last).toMatchObject({ price: "99 EUR", status: "paid" });
  expect(Date.parse((await look(id)).until)).toBeGreaterThan(Date.now() + 360 * DAY);
  await change({ ends: "later" });
  await wait(id, 366);
  await renew();
  expect(await look(id)).toMatchObject({ status: "ended" });
  expect(await paid(id)).toBe(2);
});
