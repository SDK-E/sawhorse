import { spawn, type ChildProcess } from "node:child_process";
import { asProject } from "@sdk-e/sawhorse-core";
import { expect, test } from "vitest";
import { earning, invoice, payment, payout, refund, subscription } from "../src/index.ts";
import { amountOf, priceOf } from "../src/price.ts";
import { company, plugIn } from "./company.ts";
import { build, order, sessionIn, until, type Shop } from "./house.ts";
import { startPostgres } from "./postgres.ts";

const KILLS = Number(process.env["KILLS"] ?? 2);
const MANY = 60;
const MOVES = Number(process.env["MOVES"] ?? 1000);

type Bank = Awaited<ReturnType<typeof company>>;
/** Everybody opens the link twice at once, and pays on every page they are given. */
async function customer(shop: Shop, bank: Bank, n: number) {
  const { output } = await shop.press(
    "buy",
    { thing: `Thing ${n}`, price: "7 EUR" },
    `person-${n}`,
  );
  if (n % 3 === 0) bank.state.lose++;
  const open = () => shop.visit((output as { url: string }).url).catch(() => undefined);
  let pages: (Response | undefined)[] = [];
  while (!pages.some(Boolean)) pages = await Promise.all([open(), open()]);
  for (const page of pages) {
    if (!page) continue;
    const session = sessionIn(page);
    bank.pay(session);
    for (const more of [1, 2, 3])
      await shop.hear(
        "company",
        JSON.stringify({ session, more: more % 3 }),
        new Headers({ sign: "right" }),
      );
  }
  if (n % 2 === 1) return;
  // Every second one sends it back, as soon as the shop knows of the money. Pressed twice.
  const id = (output as { url: string }).url.split("/").at(-1)!;
  const look = () => shop.machine.read({ who: null }, () => asProject(() => payment.get(id)));
  await until(async () => (await look()).status === "paid", 60_000);
  await Promise.all([1, 2].map(() => shop.press("give-back", { id }, null)));
}

/** A shop, its company and two programs that work for it, of which some are killed while `all` is under way. */
async function underKills() {
  const database = await startPostgres();
  const bank = await company();
  const shop = await build(
    { provider: plugIn(bank.url), invoices: { seller: "Shop" }, payouts: plugIn(bank.url) },
    { database: database.url, works: false },
  );
  const worker = new URL("worker.ts", import.meta.url).pathname;
  const begin = (): ChildProcess =>
    spawn(process.execPath, [worker, database.url, bank.url], { stdio: "inherit" });
  let programs = [begin(), begin()];
  return {
    bank,
    shop,
    /** One dies each time a few more were charged. */
    kill: async (many: number) => {
      for (let i = 0; i < KILLS; i++) {
        const before = bank.moved();
        await until(() => bank.moved() > before + 3 || bank.moved() >= many, 60_000);
        programs.shift()!.kill("SIGKILL");
        programs = [...programs, begin()];
      }
    },
    end: async () => {
      for (const one of programs) one.kill("SIGKILL");
      await shop.machine.close();
      bank.close();
      await database.stop();
    },
  };
}

test("programs are killed, answers get lost and notices come three times: everybody pays once", async () => {
  const { bank, shop, kill, end } = await underKills();
  const all = Promise.all(Array.from({ length: MANY }, (_, n) => customer(shop, bank, n)));
  await kill(MANY);
  await all;
  const orders = () =>
    shop.machine.read({ who: null }, () => asProject(() => order.list({ limit: 500 })));
  await until(async () => (await orders()).every(({ paid }) => paid > 0), 60_000);
  expect((await orders()).map(({ paid }) => paid)).toEqual(Array(MANY).fill(1));
  expect(new Set(bank.charges).size).toBe(MANY);
  expect(bank.charges).toHaveLength(MANY);
  const back = () =>
    shop.machine.read({ who: null }, () => asProject(() => refund.count({ status: "done" })));
  await until(async () => (await back()) === MANY / 2, 60_000);
  expect(new Set([...bank.refunds.values()].map(({ charge }) => charge)).size).toBe(MANY / 2);
  expect(bank.refunds.size).toBe(MANY / 2);
  // Every payment and every refund has its paper, and the numbers have no gap.
  const papers = () =>
    shop.machine.read({ who: null }, () =>
      asProject(() => invoice.list({ order: "number", limit: 500 })),
    );
  await until(async () => (await papers()).length === MANY * 1.5, 60_000);
  const numbers = (await papers()).map(({ number }) => Number(number.split("-")[1]));
  expect(numbers).toEqual(numbers.map((_, n) => n + 1));
  await end();
}, 180_000);

test("programs are killed while subscriptions renew: each is charged once", async () => {
  const { bank, shop, kill, end } = await underKills();
  const people = Array.from({ length: MANY / 2 }, async (_, n) => {
    const { url } = (await shop.press("join", null, `person-${n}`)).output as { url: string };
    bank.pay(sessionIn(await shop.visit(url)));
    await shop.visit(url.replace("/pay/", "/back/"));
  });
  await Promise.all(people);
  expect(bank.charges).toHaveLength(MANY / 2);
  await shop.press("all-due", null, null);
  bank.state.lose = 8;
  const read = <T>(what: () => Promise<T>) =>
    shop.machine.read({ who: null }, () => asProject(what));
  // Everybody's renewal is begun twice at the same time.
  const jobs = (await read(() => subscription.list({ limit: 500 }))).flatMap(({ id }) =>
    [1, 2].map(() => shop.press("money-renew", { id }, null)),
  );
  await kill(MANY);
  await Promise.all(jobs);
  const active = () =>
    shop.machine.read({ who: null }, () =>
      asProject(() =>
        subscription.count({
          status: "active",
          due: null,
          next: { above: new Date().toISOString() },
        }),
      ),
    );
  await until(async () => (await active()) === MANY / 2, 60_000);
  expect(new Set(bank.charges).size).toBe(MANY);
  expect(bank.charges).toHaveLength(MANY);
  await end();
}, 180_000);

test("programs are killed while many are paid out: to the cent, and nothing before its day", async () => {
  const { bank, shop, kill, end } = await underKills();
  const due = new Map<string, number>();
  const moves = Array.from({ length: MOVES }, (_, n) => {
    const who = `person-${n % 40}`;
    const cents = ((n * 7919) % 20_011) - (n % 5 === 0 ? 12_000 : 0);
    // Every tenth has not arrived yet.
    const free = new Date(n % 10 === 9 ? "2099-01-01" : "2026-01-01");
    if (n % 10 !== 9) due.set(who, (due.get(who) ?? 0) + cents);
    return { who, price: priceOf({ amount: cents, currency: "EUR" }), free };
  });
  const parts = Array.from({ length: Math.ceil(MOVES / 100) }, (_, n) =>
    moves.slice(n * 100, n * 100 + 100),
  );
  bank.state.lose = 10;
  const withdraw = () =>
    Promise.all([...due.keys(), ...due.keys()].map((who) => shop.press("withdraw", { who }, null)));
  const working = parts.map((part) => shop.press("earn-many", part, null));
  const often = async () => {
    for (let round = 0; round < 5; round++) await withdraw();
  };
  const work = Promise.all([...working, often()]);
  await kill(due.size / 2);
  await work;
  await withdraw();
  const read = <T>(what: () => Promise<T>) =>
    shop.machine.read({ who: null }, () => asProject(what));
  await until(async () => (await read(() => payout.count({ status: "asked" }))) === 0, 60_000);
  const got = new Map<string, number>();
  for (const { to, amount } of bank.payouts.values())
    got.set(to.slice(8), (got.get(to.slice(8)) ?? 0) + amount);
  // What is left is less than nothing, or it would have been sent.
  const left = await read(() =>
    earning.list({
      where: { payout: null, free: { below: "2098-01-01T00:00:00Z" } },
      limit: MOVES,
    }),
  );
  for (const { who, price } of left) got.set(who, (got.get(who) ?? 0) + amountOf(price).amount);
  expect(Object.fromEntries(got)).toEqual(Object.fromEntries(due));
  expect(
    await read(() =>
      earning.count({ payout: { not: null }, free: { above: "2098-01-01T00:00:00Z" } }),
    ),
  ).toBe(0);
  await end();
}, 400_000);
