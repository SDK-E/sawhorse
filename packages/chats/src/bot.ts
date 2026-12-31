import type { ActionEvent, Adapter, Message, Thread } from "chat";
import { SawhorseError, type AddOn, type Way } from "sawhorse";

export type Here = Parameters<AddOn["begin"]>[0];
/** By the name of the channel: its package, or an adapter you made. Loaded at the first message. */
export type Adapters = Readonly<Record<string, () => Promise<object>>>;
/** What this package says itself in a chat. */
export const WORDS = {
  open: "Open",
  yes: "Approve",
  no: "Refuse",
  over: "This isn't waiting for you, or not any more.",
  done: "Done. From now on I know you here.",
  failed: "Something went wrong. Please try it again.",
};
/** All of them, to say them in another language. */
export type Words = typeof WORDS;
type Told = Omit<Parameters<Way["execute"]>[0], "to" | "thread" | "key">;
/** What happens in the chats. */
export interface Ears {
  heard: (thread: Thread, message: Message) => Promise<void>;
  pressed: (event: ActionEvent) => Promise<void>;
}
export type Bot = ReturnType<typeof botOf>;

/** What the package brings, set up by its own settings. */
async function adapterOf([name, load]: [string, Adapters[string]]) {
  const brought = await load();
  const make = Object.entries(brought).find(([one]) => /^create\w*Adapter$/.test(one))?.[1];
  const adapter: Adapter = make ? make({ mode: "webhook" }) : brought;
  if (adapter.name === name) return [name, adapter] as const;
  const words = `chats({ ${name}: … }) brings "${adapter.name}". Give it that name.`;
  throw new SawhorseError("not_configured", words);
}

/** The libraries keep what they have to remember in the machine's database. */
const stateIn = (machine: Here["machine"]) => ({
  async query(text: string, values?: unknown[]) {
    const rows = await machine.rows(text, values);
    return { rows, rowCount: rows.length };
  },
});

async function openBot({ name: userName, machine }: Here, adapters: Adapters, ears: Ears) {
  const { Chat, ...draw } = await import("chat");
  const { createPostgresState } = await import("@chat-adapter/state-pg");
  const bot = new Chat({
    userName,
    adapters: Object.fromEntries(await Promise.all(Object.entries(adapters).map(adapterOf))),
    state: createPostgresState({ client: stateIn(machine) as never }),
    concurrency: "concurrent",
    dedupeTtlMs: 1, // our own key knows a message for ever
    logger: "warn",
  });
  bot.onDirectMessage(ears.heard);
  bot.onSubscribedMessage(ears.heard);
  bot.onNewMention((thread, message) => thread.subscribe().then(() => ears.heard(thread, message)));
  bot.onAction(["yes", "no"], ears.pressed);
  await bot.initialize();
  return { bot, draw };
}

/** One bot for all chats. The libraries come with the first message: they are bigger than all the rest. */
export function botOf(here: Here, adapters: Adapters, words: Words) {
  let ears: Ears;
  let opened: ReturnType<typeof openBot> | undefined;
  function open() {
    opened ??= openBot(here, adapters, ears);
    opened.catch(() => (opened = undefined)); // the next message tries it again
    return opened;
  }
  return {
    words,
    has: (channel: string) => Object.hasOwn(adapters, channel),
    listen: (all: Ears) => void (ears = all),
    threadOf: async (id: string) => (await open()).bot.thread(id),
    /** The conversation with one person. */
    talkTo: async (channel: string, to: string): Promise<string> =>
      (await open()).bot.getAdapter(channel)!.openDM!(to),
    /** What a chat sends us. The adapter checks that it comes from there. */
    async take(channel: string, request: Request): Promise<Response> {
      const begun: Promise<unknown>[] = [];
      const waitUntil = (one: Promise<unknown>) => void begun.push(one);
      const how = { waitUntil, propagateHandlerErrors: true };
      const said = await (await open()).bot.webhooks[channel]!(request, how);
      await Promise.all(begun); // only when all is written down, the chat hears that we have it
      return said;
    },
    async post(thread: string, { title, text, url, question: value }: Told): Promise<void> {
      const { bot, draw } = await open();
      const buttons = value
        ? (["yes", "no"] as const).map((id) => draw.Button({ id, value, label: words[id] }))
        : url && [draw.LinkButton({ url: new URL(url, here.url).href, label: words.open })];
      const children = [text && draw.CardText(text), buttons && draw.Actions(buttons)];
      const card = draw.Card({ title, children: children.filter((one) => !!one) });
      await bot.thread(thread).post(card);
    },
  };
}
