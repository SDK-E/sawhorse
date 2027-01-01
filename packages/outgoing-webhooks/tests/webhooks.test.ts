import { asProject, sql } from "@sdk-e/sawhorse-core";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { tell, webhookDelivery, webhookEndpoint } from "../src/index.ts";
import { build, listener, order, until, type Shop } from "./house.ts";

/** As if the time for the next try had come. */
const DUE =
  "update sawhorse.call set due = now() where name = 'webhook-deliver' and status = 'queued'";
let shop: Shop;
let other: Awaited<ReturnType<typeof listener>>;
beforeAll(async () => {
  other = await listener();
  shop = await build({
    events: {
      "order.created": order.created(),
      "order.paid": {
        on: order.changed("status"),
        title: "An order was paid",
        when: ({ record }) => record.status === "paid",
      },
      "order.removed": { on: order.removed(), to: ({ record }) => record.owner },
      "order.named": { on: order.created(), to: ({ record }) => record.buyer },
      "report.ready": { title: "A report can be fetched" },
    },
  });
});
beforeEach(() => {
  other.heard.length = 0;
  other.state.status = 200;
  other.state.headers = {};
});
afterAll(async () => {
  other.close();
  await shop.machine.close();
});

/** Somebody gives an address, and hears what it is signed with. */
const open = async (who: string, events: string[], more: object = {}) => {
  const id = await shop.press("webhook-save", { url: `${other.url}/${who}`, events, ...more }, who);
  return { id, secret: (await shop.press("webhook-secret", { id }, who)).secret as string };
};
const close = (id: string, who: string) => shop.press("webhook-remove", { id }, who);
const deliveries = (endpoint: string, who: string) =>
  shop.run(() => webhookDelivery.list({ where: { endpoint }, order: "created" }), who);

test("another program hears what happened, signed as the open standard says", async () => {
  const { id, secret } = await open("ana", ["order.created", "order.paid"]);
  expect(secret).toMatch(/^whsec_[\w+/]{43}=$/);
  const { id: made } = await shop.run(() => order.create({ thing: "lamp" }));
  await until(() => other.heard.length === 1);
  const said = other.read(other.heard[0]!, secret);
  expect(said).toMatchObject({ type: "order.created", data: { id: made, thing: "lamp" } });
  expect(Date.parse(said.timestamp)).toBeGreaterThan(Date.now() - 60_000);
  await shop.run(() => order.change(made, { status: "paid" }));
  await until(() => other.heard.length === 2);
  expect(other.read(other.heard[1]!, secret).type).toBe("order.paid");
  // Back to open: nobody asked to hear that.
  await shop.run(() => order.change(made, { status: "open" }));
  await until(async () => (await deliveries(id, "ana")).every((one: any) => one.tries === 1));
  expect((await deliveries(id, "ana")).map((one: any) => [one.status, one.answer])).toEqual([
    ["arrived", "200"],
    ["arrived", "200"],
  ]);
  await close(id, "ana");
});

test("each hears only of what they may read", async () => {
  const [ana, ben, boss] = [
    await open("ana", ["order.created"]),
    await open("ben", ["order.created"]),
    await open("boss", ["order.created"]),
  ];
  await shop.run(() => order.create({ thing: "chair" }));
  await until(() => other.heard.length === 2);
  await new Promise((done) => setTimeout(done, 300));
  expect(other.heard.map(({ path }) => path).toSorted()).toEqual(["/ana", "/boss"]);
  await expect(shop.press("webhook-secret", { id: ana.id }, "ben")).rejects.toThrow();
  await expect(deliveries(ana.id, "ben")).resolves.toEqual([]);
  await Promise.all([close(ana.id, "ana"), close(ben.id, "ben"), close(boss.id, "boss")]);
});

test("of a record that is gone they hear whom the project names, and of what the project tells itself too", async () => {
  const ana = await open("ana", ["order.removed", "report.ready"]);
  const ben = await open("ben", ["order.removed", "report.ready"]);
  const { id } = await shop.run(() => order.create({ thing: "table" }));
  await shop.run(() => order.remove(id));
  await until(() => other.heard.length === 1);
  expect(other.read(other.heard[0]!, ana.secret)).toMatchObject({
    type: "order.removed",
    data: { id },
  });
  await shop.run(() => tell("report.ready", { month: "2027-01" }, { to: "ben" }));
  await until(() => other.heard.length === 2);
  expect(other.read(other.heard[1]!, ben.secret).data).toEqual({ month: "2027-01" });
  await Promise.all([close(ana.id, "ana"), close(ben.id, "ben")]);
});

test("whom the project names hears of a record only if they may read it", async () => {
  const ben = await open("ben", ["order.named"]);
  const ana = await open("ana", ["order.named"]);
  await shop.run(() => order.create({ thing: "lamp", buyer: "ben" }));
  await shop.run(() => order.create({ thing: "lamp", buyer: "ana" }));
  await until(() => other.heard.length === 1);
  await new Promise((done) => setTimeout(done, 300));
  expect(other.heard.map(({ path }) => path)).toEqual(["/ana"]);
  await Promise.all([close(ana.id, "ana"), close(ben.id, "ben")]);
});

test("what doesn't arrive is tried again later with the same number, and as late as they ask for", async () => {
  const { id, secret } = await open("ana", ["order.created"]);
  other.state.status = 503;
  other.state.headers = { "retry-after": "120" };
  await shop.run(() => order.create({ thing: "lamp" }));
  await until(async () => (await deliveries(id, "ana"))[0]?.tries === 1);
  const [first] = await deliveries(id, "ana");
  expect(first).toMatchObject({ status: "waiting", answer: "503" });
  expect(Date.parse(first.next) - Date.now()).toBeGreaterThan(110_000);
  other.state.status = 200;
  // As if two minutes had gone by.
  await shop.machine.rows(DUE);
  await until(() => other.heard.length === 2, 15_000);
  const [one, two] = other.heard.map(({ headers }) => headers["webhook-id"]);
  expect(two).toBe(one);
  other.read(other.heard[1]!, secret);
  await until(async () => (await deliveries(id, "ana"))[0].status === "arrived");
  await close(id, "ana");
});

test("who says that the address is gone is left alone, and its owner is told", async () => {
  const { id } = await open("ana", ["order.created"]);
  other.state.status = 410;
  await shop.run(() => order.create({ thing: "lamp" }));
  await until(async () => (await shop.run(() => webhookEndpoint.get(id))).off === "gone");
  await until(() => shop.told.some(({ to }) => to === "ana"));
  await shop.run(() => order.create({ thing: "lamp" }));
  await new Promise((done) => setTimeout(done, 300));
  expect(other.heard).toHaveLength(1);
  // Mended over there: on again, and what was missed is sent once more.
  other.state.status = 200;
  await shop.press("webhook-save", { id, off: false });
  const [missed] = await deliveries(id, "ana");
  await shop.press("webhook-send", { delivery: missed.id });
  await until(() => other.heard.length === 2);
  await close(id, "ana");
});

test("where nothing arrived for three days nothing goes any more, and the owner is told", async () => {
  const { id } = await open("ben", ["order.created"]);
  other.state.status = 500;
  await shop.run(() => order.create({ thing: "lamp" }), "ben");
  await until(async () => (await deliveries(id, "ben"))[0]?.tries === 1);
  // As if all but the last try had gone by.
  await shop.run(() =>
    asProject(() => sql("update webhook_delivery set tries = 9 where status = 'waiting'")),
  );
  await shop.machine.rows(DUE);
  await until(
    async () => (await shop.run(() => webhookEndpoint.get(id), "ben")).off === "failing",
    15_000,
  );
  await until(() => shop.told.some(({ to }) => to === "ben"));
  expect((await deliveries(id, "ben"))[0]).toMatchObject({ status: "failed", answer: "500" });
  await close(id, "ben");
});

test("a new secret signs at once, and the old one too for a day", async () => {
  const { id, secret } = await open("ana", ["order.created"]);
  const { secret: fresh } = await shop.press("webhook-secret", { id, renew: true });
  expect(fresh).not.toBe(secret);
  await shop.press("webhook-send", { endpoint: id });
  await until(() => other.heard.length === 1);
  expect(other.read(other.heard[0]!, secret)).toEqual(other.read(other.heard[0]!, fresh));
  expect(other.read(other.heard[0]!, fresh).type).toBe("webhook.test");
  await close(id, "ana");
});

test("an address has to be one that may be asked, and an event one that there is", async () => {
  const save = (url: string, events = ["order.created"]) =>
    shop.press("webhook-save", { url, events });
  await expect(save("http://elsewhere.example/hook")).rejects.toThrow("https");
  await expect(save("https://ana:secret@elsewhere.example/hook")).rejects.toThrow("password");
  await expect(save("nonsense")).rejects.toThrow("https");
  await expect(save(other.url, ["order.lost"])).rejects.toThrow("order.lost");
  expect(await shop.visit("/events")).toContainEqual({
    name: "order.paid",
    title: "An order was paid",
  });
});

test("while one builds, what would go elsewhere is shown and not sent", async () => {
  const input = { url: "https://elsewhere.example/hook", events: ["report.ready"] };
  const id = await shop.press("webhook-save", input);
  await shop.run(() => tell("report.ready", { month: "2027-02" }, { to: "ana" }));
  await until(() => shop.shown.some((one) => one.includes("2027-02")));
  expect(shop.shown.at(-1)).toContain("https://elsewhere.example/hook");
  await close(id, "ana");
});
