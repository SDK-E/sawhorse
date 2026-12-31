import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { Action, AddOn, Way } from "sawhorse";
import { botOf, WORDS, type Adapters, type Bot, type Words } from "./bot.ts";
import { hearing } from "./hear.ts";

/** The settings of the chats we know. Another one says by itself what it misses. */
const SETTINGS: Readonly<Record<string, string[]>> = {
  slack: ["SLACK_BOT_TOKEN", "SLACK_SIGNING_SECRET"],
  telegram: ["TELEGRAM_BOT_TOKEN", "TELEGRAM_WEBHOOK_SECRET_TOKEN"],
};
/** How the adapters call it when a person has blocked us or is gone. */
const GONE = ["PermissionError", "ResourceNotFoundError"];

const wayOf = (channel: string, bot: Bot): Way => ({
  kind: "way",
  name: channel,
  async execute({ to = "", thread, ...told }) {
    try {
      await bot.post(thread ?? (await bot.talkTo(channel, to)), told);
      return true;
    } catch (error) {
      if (GONE.includes((error as Error).name)) return false;
      throw error;
    }
  },
});

/** Brings chats: `addOns: [chats({ slack: () => import("@chat-adapter/slack") })]`. Agents with this channel answer there. */
export function chats(adapters: Adapters, words: Partial<Words> = {}): AddOn {
  const channels = Object.keys(adapters);
  return {
    name: "chats",
    channels,
    settings: channels.flatMap((one) => SETTINGS[one] ?? []),
    begin(here) {
      const bot = botOf(here, adapters, { ...WORDS, ...words });
      const { answer, hear } = hearing(here, bot);
      const door = new Hono().use(bodyLimit({ maxSize: 1_000_000 }));
      door.all("/api/chats/:channel", ({ req }) => hear(req.param("channel"), req.raw));
      return {
        things: [...channels.map((one) => wayOf(one, bot)), answer as Action],
        answer: (request) => door.fetch(request),
      };
    },
  };
}
