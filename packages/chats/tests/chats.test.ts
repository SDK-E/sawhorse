import { agent } from "@sdk-e/sawhorse-agents";
import { tool } from "@sdk-e/sawhorse-core";
import { afterEach, expect, test, vi } from "vitest";
import { notify } from "@sdk-e/sawhorse-messages";
import { chats } from "../src/index.ts";
import {
  build,
  company,
  fromSlack,
  slackAt,
  slackMessage,
  slackPress,
  slackSays,
  telegramAt,
  until,
  type Heard,
  type House,
} from "./house.ts";

let house: House;
let slack: Awaited<ReturnType<typeof company>>;
afterEach(async () => {
  await house?.close();
  slack?.close();
});

const echo = {
  ...tool({
    name: "helper",
    execute: async ({ message }: { message: string }, context) => {
      if (message !== "sell") return { text: `**You** said ${message}, ${context.who}` };
      return { text: (await context.approval("sellIt", { price: 40 })) ? "Sold." : "Kept." };
    },
  }),
  kind: "agent",
  channels: ["slack", "telegram"],
};
const start = async (options = {}) => {
  slack = await company(slackSays);
  house = await build({ slack: slackAt(slack.url) }, { more: [echo], ...options });
};
const posts = () =>
  slack.heard
    .filter(({ path }) => path.includes("chat.postMessage"))
    .map(({ body }) => decodeURIComponent(body.toString().replaceAll("+", " ")));

test("an agent answers in Slack, once for each message, and a forged one is refused", async () => {
  await start();
  const message = slackMessage("U1", "hello");
  expect((await house.hear(fromSlack(message, { secret: "wrong" }))).status).toBe(401);
  for (let i = 0; i < 2; i++) expect((await house.hear(fromSlack(message))).status).toBe(200);
  await until(() => posts().length > 0);
  await new Promise((go) => setTimeout(go, 300));
  expect(posts()).toHaveLength(1);
  expect(posts()[0]).toContain("said hello, guest:slack/U1");
});

test("a question is asked in the conversation, and only who asked may press", async () => {
  await start();
  await house.hear(fromSlack(slackMessage("U1", "sell")));
  await until(() => posts().length === 1);
  expect(posts()[0]).toContain("Sell it");
  const value = /"value":"(\d+)"/.exec(posts()[0]!)![1]!;
  await house.hear(fromSlack(slackPress("U2", "yes", value), { form: true }));
  await until(() => posts().length === 2);
  expect(posts()[1]).toContain("isn't waiting for you");
  await house.hear(fromSlack(slackPress("U1", "yes", value), { form: true }));
  await until(() => posts().length === 4);
  expect(posts().slice(2).join()).toContain("Approve ✓");
  expect(posts().slice(2).join()).toContain("Sold.");
});

test("a code connects an account: the same person from then on, told there first", async () => {
  await start();
  const { output } = await house.press("ana", "connect-notifications", { channel: "slack" });
  await house.hear(fromSlack(slackMessage("U1", output)));
  await until(() => posts().length === 1);
  await house.hear(fromSlack(slackMessage("U1", "hello")));
  await until(() => posts().length === 2);
  expect(posts()[1]).toContain("said hello, ana");
  await house.run(() => notify("ana", { title: "Late", url: "/loans/12" }));
  await until(() => posts().length === 3);
  expect(posts()[2]).toContain("https://tools.example/loans/12");
  expect(house.mails).toEqual([]);
  // Somebody else with the same code gets nothing.
  await house.hear(fromSlack(slackMessage("U2", output)));
  await house.hear(fromSlack(slackMessage("U2", "hello")));
  await until(() => posts().some((one) => one.includes("guest:slack/U2")));
});

/** What Telegram says, where one person may have blocked us. */
const telegramSays =
  (isBlocked: () => boolean) =>
  ({ path }: Heard) => {
    if (/send(Rich)?Message$/.test(path) && isBlocked())
      return {
        status: 403,
        json: { ok: false, error_code: 403, description: "Forbidden: bot was blocked by the user" },
      };
    const me = { id: 1, is_bot: true, first_name: "Tools", username: "tools_bot" };
    const sent = { message_id: ++n, date: 1, chat: { id: 77, type: "private" }, text: "" };
    return { json: { ok: true, result: path.endsWith("/getMe") ? me : sent } };
  };
let n = 0;
const fromTelegram = (text: string, secret = "secret") => {
  const from = { id: 77, is_bot: false, first_name: "Ana" };
  const chat = { id: 77, type: "private", first_name: "Ana" };
  const message = { message_id: ++n, date: Math.floor(Date.now() / 1000), text, from, chat };
  return new Request("https://tools.example/api/chats/telegram", {
    method: "POST",
    headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": secret },
    body: JSON.stringify({ update_id: n, message }),
  });
};

test("Telegram, by the same door; who blocked us gets a mail", async () => {
  let blocked = false;
  slack = await company(telegramSays(() => blocked));
  house = await build({ telegram: telegramAt(slack.url) }, { more: [echo] });
  const said = () =>
    slack.heard
      .filter(({ path }) => /send(Rich)?Message$/.test(path))
      .map(({ body }) => body.toString());
  const { output } = await house.press("ana", "connect-notifications", { channel: "telegram" });
  expect((await house.hear(fromTelegram(output, "wrong"))).status).toBe(401);
  expect((await house.hear(fromTelegram(output))).status).toBe(200);
  await until(() => said().length === 1);
  await house.hear(fromTelegram("hello"));
  await until(() => said().length === 2);
  expect(said()[1]).toContain("said hello, ana");
  blocked = true;
  await house.run(() => notify("ana", { title: "Late" }));
  await until(() => house.mails.length === 1);
});

test("an agent with a model answers with what it said", async () => {
  await start({ more: [agent({ name: "real", model: "stand-in", channels: ["slack"] })] });
  await house.hear(fromSlack(slackMessage("U1", "hello")));
  await until(() => posts().length === 1);
});

test("while one builds nobody listens, and an unknown chat isn't there", async () => {
  await start({ show: () => {} });
  expect((await house.hear(fromSlack(slackMessage("U1", "hello")))).status).toBe(404);
  await house.close();
  await start();
  const other = new Request("https://tools.example/api/chats/fax", { method: "POST" });
  expect((await house.hear(other)).status).toBe(404);
  const long = fromSlack(slackMessage("U1", "x".repeat(1_100_000)));
  expect((await house.hear(long)).status).toBe(413);
  expect(slack.heard).toEqual([]);
});

test("the framework hears which settings and channels there are, and a wrong name is told", async () => {
  const added = chats({ slack: slackAt(""), telegram: telegramAt("") });
  expect(added.channels).toEqual(["slack", "telegram"]);
  expect(added.settings).toContain("TELEGRAM_WEBHOOK_SECRET_TOKEN");
  slack = await company(slackSays);
  house = await build({ work: slackAt(slack.url) }, { more: [echo] });
  const said = vi.spyOn(console, "error").mockImplementation(() => {});
  const asked = new Request("https://tools.example/api/chats/work", { method: "POST" });
  expect((await house.hear(asked)).status).toBe(500);
  expect(String(said.mock.calls[0])).toContain('brings "slack". Give it that name.');
  said.mockRestore();
});
