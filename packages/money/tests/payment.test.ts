import { asProject, forget, undo } from "@sdk-e/sawhorse-core";
import { afterAll, beforeAll, expect, test } from "vitest";
import { payment, money, standIn } from "../src/index.ts";
import { pay } from "../src/test.ts";
import { company, plugIn } from "./company.ts";
import { build, order, sessionIn, until, WHERE, type Shop } from "./house.ts";

let shop: Shop;
let bank: Awaited<ReturnType<typeof company>>;
beforeAll(async () => {
  bank = await company();
  shop = await build({ provider: [plugIn(bank.url), plugIn(bank.url, "old")] });
});
afterAll(async () => {
  await shop.machine.close();
  bank.close();
});

const bought = async (who = "ana", price = "29 EUR") => {
  const { id, output } = await shop.press("buy", { thing: "Handbook", price }, who);
  const { id: ordered, url } = output as { id: string; url: string };
  return { call: id, ordered, url, id: url.split("/").at(-1)! };
};
const kept = (id: string) => shop.run(() => asProject(() => payment.get(id)));
const paidTimes = async (id: string) => (await shop.run(() => asProject(() => order.get(id)))).paid;
const right = new Headers({ sign: "right" });

test("somebody buys, pays at the company, comes back, and the order knows it once", async () => {
  const { url, id, ordered } = await bought();
  const session = sessionIn(await shop.visit(url));
  expect(bank.pages.get(session)!.bill).toMatchObject({
    amount: 2900,
    currency: "EUR",
    title: "Handbook",
    email: "ana@example.test",
    back: `${WHERE}/api/money/back/${id}`,
  });
  // Not paid yet: they come back, and nothing is said to be paid.
  expect(sessionIn(await shop.visit(`/api/money/back/${id}`))).toBe(ordered);
  expect((await kept(id)).status).toBe("open");
  bank.pay(session);
  const notice = JSON.stringify({ session, n: 1 });
  await Promise.all([
    shop.hear("company", notice, right),
    shop.hear("company", notice, right),
    shop.hear("company", JSON.stringify({ session, n: 2 }), right),
    shop.visit(`/api/money/back/${id}`),
  ]);
  await until(() => paidTimes(ordered));
  await new Promise((go) => setTimeout(go, 300));
  expect(await paidTimes(ordered)).toBe(1);
  expect(await kept(id)).toMatchObject({
    status: "paid",
    charge: `ch-${session}`,
    price: "29 EUR",
  });
  // The link of something paid leads home, not to another page to pay.
  expect((await shop.visit(url)).headers.get("location")).toBe(`/orders/${ordered}`);
  expect(bank.charges.filter((one) => one === id)).toHaveLength(1);
});

test("many tries and lost answers give one page to pay", async () => {
  const { url, id } = await bought();
  bank.state.lose = 2;
  const ways = await Promise.all([1, 2, 3, 4].map(() => shop.visit(url)));
  expect(new Set(ways.map(sessionIn)).size).toBe(1);
  expect([...bank.pages.values()].filter(({ bill }) => bill.id === id)).toHaveLength(1);
});

test("a page that is over gives a new one", async () => {
  const { url } = await bought();
  const first = sessionIn(await shop.visit(url));
  bank.pages.get(first)!.status = "expired";
  const [second, same] = (await Promise.all([shop.visit(url), shop.visit(url)])).map(sessionIn);
  expect(second).not.toBe(first);
  expect(same).toBe(second);
});

test("a notice that never came is made up for", async () => {
  const { url, id } = await bought();
  bank.pay(sessionIn(await shop.visit(url)));
  await shop.press("money-look-again", null, null);
  expect((await kept(id)).status).toBe("paid");
});

test("a false notice, another sum and a stranger change nothing", async () => {
  const { url, id } = await bought();
  const session = sessionIn(await shop.visit(url));
  expect(await shop.hear("company", JSON.stringify({ session }))).toBe("refused");
  // A real notice about a page nobody has paid.
  const call = await shop.hear("company", JSON.stringify({ session }), right);
  await shop.machine.settled((call as { id: string }).id);
  expect((await kept(id)).status).toBe("open");
  bank.pages.get(session)!.bill.amount = 29;
  bank.pay(session);
  await expect(shop.visit(`/api/money/back/${id}`)).rejects.toMatchObject({
    code: "money.wrong_amount",
  });
  expect((await kept(id)).status).toBe("open");
  await expect(shop.run(() => payment.get(id), "ben")).rejects.toMatchObject({ code: "not_found" });
  await expect(shop.run(() => payment.change(id, { status: "paid" }), "ana")).rejects.toMatchObject(
    { code: "forbidden" },
  );
});

test("what fails asks for no money, and a wrong price is told at once", async () => {
  const count = () => shop.run(() => asProject(() => payment.count()));
  const before = await count();
  expect((await shop.press("buy", { thing: "A", price: "5 EUR", fails: true })).status).toBe(
    "failed",
  );
  for (const price of ["5", "0 EUR", "1.999 EUR", "-3 EUR", "1.5 JPY"])
    expect((await shop.press("buy", { thing: "A", price })).output).toMatchObject({
      code: "invalid_input",
    });
  expect(await count()).toBe(before);
});

test("undo and forgetting leave what was paid", async () => {
  const unpaid = await bought("cy");
  const { url, id, call } = await bought("cy");
  const session = sessionIn(await shop.visit(url));
  bank.pay(session);
  const { id: back } = (await shop.hear("company", JSON.stringify({ session }), right)) as {
    id: string;
  };
  await shop.machine.settled(back);
  await expect(shop.run(() => undo(call), "cy")).rejects.toMatchObject({ code: "conflict" });
  // Also the project itself can't take back that it was paid.
  await expect(shop.run(() => asProject(() => undo(back)))).rejects.toMatchObject({
    code: "conflict",
  });
  await shop.run(() => forget("cy"), "cy");
  expect(await kept(id)).toMatchObject({ status: "paid", owner: "gone" });
  await expect(kept(unpaid.id)).rejects.toMatchObject({ code: "not_found" });
});

test("while one builds, a stand-in takes the money; live it doesn't start without a company", async () => {
  const here = await build({}, { live: false });
  const { output } = await here.press("buy", { thing: "<b>Tea", price: "3 EUR" });
  const { url, id } = output as { url: string; id: string };
  const page = (await here.visit(url)).headers.get("location")!;
  expect(await (await here.visit(page)).text()).toContain("&lt;b&gt;Tea".replace(">", "&#62;"));
  const home = await here.visit(page, new URLSearchParams({ pay: "yes" }));
  expect(home.headers.get("location")).toMatch(/^\/api\/money\/back\//);
  expect((await here.visit(home.headers.get("location")!)).headers.get("location")).toBe(
    `/orders/${id}`,
  );
  await until(async () => (await here.run(() => asProject(() => order.get(id)))).paid === 1);
  await here.machine.close();
  await expect(async () => money().begin({} as never)).rejects.toThrow("needs a payment company");
});

test("named in the configuration, the stand-in works live as well, for a trial with people", async () => {
  const here = await build({ provider: standIn() });
  const { url, id } = (await here.press("buy", { thing: "Tea", price: "3 EUR" })).output as {
    url: string;
    id: string;
  };
  const ana = {
    ask: (path: string, form?: string) =>
      here.visit(path, form ? new URLSearchParams(form) : undefined),
  };
  const paid = async () => (await here.run(() => asProject(() => order.get(id)))).paid;
  await pay(ana, url, { pays: false });
  expect(await paid()).toBe(0);
  // Of a page from before the program started anew it knows nothing: they get a new one.
  const old = `/api/money/at/stand-in/${url.split("/").at(-1)}-7`;
  for (const form of [undefined, "pay=yes"])
    expect((await ana.ask(old, form)).headers.get("location")).toBe(url);
  const page = (await ana.ask(url)).headers.get("location")!;
  await pay(ana, url);
  await until(async () => (await paid()) === 1);
  const after = await (await ana.ask(page)).text();
  expect(after).toContain("is paid");
  expect(after).not.toContain('value="yes"');
  await pay(ana, url); // once more: nothing happens
  expect(await paid()).toBe(1);
  await expect(pay(ana, "/orders")).rejects.toThrow("no page to pay");
  const elsewhere = { ask: async () => Response.redirect("https://pay.example/1", 303) };
  await expect(pay(elsewhere, url)).rejects.toThrow("real company, pay.example");
  await here.machine.close();
});

test("a payment can be held to some ways of paying, and never opens where the company can't do that", async () => {
  const ask = async (ways: string[]) =>
    (await shop.press("buy", { thing: "Share", price: "36 EUR", ways })).output as { url: string };
  const session = sessionIn(await shop.visit((await ask(["bank"])).url));
  expect(bank.pages.get(session)!.bill.ways).toEqual(["bank"]);
  expect(bank.pages.get(sessionIn(await shop.visit((await bought()).url)))!.bill.ways).toBe(
    undefined,
  );
  const { url } = await ask(["bank", "card"]);
  await expect(shop.visit(url)).rejects.toMatchObject({ code: "not_configured" });
  const wrong = await shop.press("buy", { thing: "Share", price: "36 EUR", ways: [] });
  expect(wrong.status).toBe("failed");
});
