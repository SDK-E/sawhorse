import { createHmac } from "node:crypto";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { createSlackAdapter } from "@chat-adapter/slack";
import { createTelegramAdapter } from "@chat-adapter/telegram";
import { action, createMachine, type Action, type Machine, type Model } from "@sdk-e/sawhorse-core";
import { createMessages, type Mail, type Way } from "@sdk-e/sawhorse-messages";
import type { AddOn } from "sawhorse";
import { chats, type Adapters } from "../src/index.ts";

export interface House {
  machine: Machine;
  mails: Mail[];
  /** What a chat sends us. */
  hear: (request: Request) => Promise<Response>;
  /** Runs this as nobody. */
  run: (execute: Action["execute"]) => Promise<any>;
  press: (who: string, name: string, input: unknown) => Promise<any>;
  close: () => Promise<void>;
}
type Here = Parameters<AddOn["begin"]>[0];
const hereOf = (machine: Machine, all: Map<string, Action | Model>, show?: () => void) =>
  ({
    machine,
    name: "Tools",
    url: "https://tools.example",
    show,
    things: () => [...all.values()].map((made) => ({ ...made, made, file: "", exported: "" })),
    emailOf: async (who: string) => `${who}@example.test`,
    having: async () => [],
  }) as unknown as Here;

/** A project with chats, put together as the framework does it. Its mails end in a list. */
export async function build(
  adapters: Adapters,
  how: { more?: Action[]; database?: string; works?: boolean; show?: () => void } = {},
): Promise<House> {
  const { more = [], database = "file:", works = true, show } = how;
  const all = new Map<string, Action | Model>();
  const add = (list: readonly (Action | Model)[]) => list.forEach((one) => all.set(one.name, one));
  add(more);
  const machine = await createMachine({ database, find: (name) => all.get(name) as Action });
  const mails: Mail[] = [];
  const here = hereOf(machine, all, show);
  const added = await chats(adapters).begin(here);
  add(added.things!);
  const messages = await createMessages({
    ...here,
    mail: async (mail) => void mails.push(mail),
    patience: 0,
    ways: () => [...all.values()].filter((one) => (one.kind as string) === "way") as Way[],
  });
  add([...messages.models, ...messages.actions]);
  await machine.apply([...all.values()]);
  if (works) machine.work();
  let n = 0;
  const settle = async (made: Action, input: unknown, who: string | null) =>
    machine.settled((await machine.start(made, input, { who })).id);
  return {
    machine,
    mails,
    hear: async (request) => added.answer!(request, undefined as never),
    run: async (execute) => {
      const made = action({ name: `work-${++n}`, execute });
      add([made]);
      return settle(made, null, null);
    },
    press: (who, name, input) => settle(all.get(name) as Action, input, who),
    close: () => machine.close(),
  };
}

export async function until<T>(look: () => T | Promise<T>, ms = 5000): Promise<NonNullable<T>> {
  for (const end = Date.now() + ms; ;) {
    const found = await look();
    if (found) return found as NonNullable<T>;
    if (Date.now() > end) throw new Error(`Nothing came: ${look}`);
    await new Promise((go) => setTimeout(go, 20));
  }
}

export interface Heard {
  path: string;
  headers: IncomingMessage["headers"];
  body: Buffer;
}
/** A company that writes down what it is asked. */
export async function company(
  answer: (heard: Heard) => { status?: number; json?: unknown } = () => ({}),
) {
  const heard: Heard[] = [];
  const server: Server = createServer(async (asked, said) => {
    const pieces: Buffer[] = [];
    for await (const piece of asked) pieces.push(piece as Buffer);
    const one = { path: asked.url!, headers: asked.headers, body: Buffer.concat(pieces) };
    heard.push(one);
    const { status = 200, json = {} } = answer(one);
    said.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(json));
  });
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { heard, url, close: () => (server.closeAllConnections(), server.close()) };
}

export const slackAt = (url: string) => async () =>
  createSlackAdapter({ botToken: "xoxb-test", signingSecret: "secret", apiUrl: `${url}/api/` });
export const telegramAt = (url: string) => async () =>
  createTelegramAdapter({
    botToken: "1:test",
    secretToken: "secret",
    apiBaseUrl: url,
    userName: "tools_bot",
    mode: "webhook",
  } as never);

export function fromSlack(body: unknown, { secret = "secret", form = false } = {}): Request {
  const text = form ? `payload=${encodeURIComponent(JSON.stringify(body))}` : JSON.stringify(body);
  const at = String(Math.floor(Date.now() / 1000));
  const sign = createHmac("sha256", secret).update(`v0:${at}:${text}`).digest("hex");
  return new Request("https://tools.example/api/chats/slack", {
    method: "POST",
    headers: {
      "content-type": form ? "application/x-www-form-urlencoded" : "application/json",
      "x-slack-request-timestamp": at,
      "x-slack-signature": `v0=${sign}`,
    },
    body: text,
  });
}
let ts = 1000;
export const slackMessage = (user: string, text: string, id = `1700000000.00${++ts}`) => ({
  type: "event_callback",
  team_id: "T1",
  api_app_id: "A1",
  event_id: `Ev${id}`,
  event: {
    type: "message",
    channel_type: "im",
    channel: `D${user}`,
    user,
    text,
    ts: id,
    team: "T1",
  },
});
export const slackPress = (user: string, action_id: string, value: string) => ({
  type: "block_actions",
  team: { id: "T1", domain: "t" },
  user: { id: user, username: user, name: user, team_id: "T1" },
  api_app_id: "A1",
  trigger_id: "1",
  container: { type: "message", message_ts: "1700000000.000001", channel_id: `D${user}` },
  channel: { id: `D${user}`, name: "dm" },
  message: { ts: "1700000000.000001", type: "message", text: "" },
  actions: [{ type: "button", action_id, value, block_id: "b", action_ts: "1" }],
});
let made = 0;
export const slackSays = ({ path }: Heard) => ({
  json: path.includes("auth.test")
    ? { ok: true, user_id: "UBOT", bot_id: "BBOT", user: "tools", team_id: "T1" }
    : path.includes("conversations.open")
      ? { ok: true, channel: { id: "DU1" } }
      : path.includes("users.info")
        ? { ok: true, user: { id: "U1", name: "ana", real_name: "Ana" } }
        : { ok: true, ts: `1700000001.00${++made}`, channel: "DU1" },
});
