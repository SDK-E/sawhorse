import type { ActionEvent, Message, Thread } from "chat";
import { asProject, type Action, type Agent, type Model } from "sawhorse";
import type { Bot, Here } from "./bot.ts";

type Where = { channel: string; to: string };
type Heard = { channel: string; thread: string; text: string };
/** Who asked for this code a moment ago. */
const ASKED = `select who from sawhorse.call where name = 'connect-notifications' and status = 'done'
  and output = to_jsonb($1::text) and ended > now() - interval '15 minutes'`;
/** Whoever isn't connected is a guest, by a name that no browser can have. */
const guest = ({ channel, to }: Where): string => `guest:${channel}/${to}`;

/** Who writes there. */
const peopleAt = ({ machine, things }: Here) => {
  const named = (name: string) => things().find((one) => one.name === name)!.made;
  return {
    async personOf(where: Where): Promise<string> {
      const address = named("notification-address") as Model;
      const those = () => asProject(() => address.list({ where }));
      const [known] = await machine.read({ who: null }, those);
      return known?.owner ?? guest(where);
    },
    /** A code connects this account to whoever got it. One that somebody used already is a message like any other. */
    async connects(where: Where, key: string): Promise<boolean> {
      const [asked] = await machine.rows<{ who: string }>(ASKED, [key]);
      if (!asked) return false;
      const by = { who: asked.who, key };
      const { id, input } = await machine.start(named("connected-address") as Action, where, by);
      if ((input as Where).to !== where.to) return false;
      await machine.settled(id);
      await machine.become(guest(where), asked.who);
      return true;
    },
  };
};

/** An agent answers where it was asked, as the person who asked. A question on the way is asked there too. */
const answering = ({ things }: Here, bot: Bot): Action<Heard> => ({
  kind: "message",
  name: "answer-message",
  retries: 5,
  async execute({ channel, thread, text }, context) {
    const agent = things()
      .map(({ made }) => made as Agent)
      .find((one) => one.kind === "agent" && one.channels?.includes(channel));
    if (!agent) return;
    const to = await bot.threadOf(thread);
    await to.startTyping().catch(() => {});
    const input = { message: text, threadId: thread };
    const [said] = await context.calls([{ action: agent, input, key: "agent" }]);
    const markdown = said instanceof Error ? bot.words.failed : (said as { text: string }).text;
    await context.step("reply", async () => void (await to.post({ markdown })));
  },
});

/** What people write and press there, each written down once as a call of theirs. */
export function hearing(here: Here, bot: Bot) {
  const { machine, show } = here;
  const { words } = bot;
  const { personOf, connects } = peopleAt(here);
  const answer = answering(here, bot);
  bot.listen({
    async heard(thread: Thread, { id, text, author }: Message) {
      if (author.isBot === true || author.isMe) return;
      const where = { channel: thread.adapter.name, to: author.userId };
      if (thread.isDM && (await connects(where, text.trim())))
        return void (await thread.post(words.done));
      const by = { who: await personOf(where), key: `${thread.id} ${id}` };
      await machine.start(answer, { channel: where.channel, thread: thread.id, text }, by);
    },
    async pressed({ adapter, user, value, actionId, thread }: ActionEvent) {
      const who = await personOf({ channel: adapter.name, to: user.userId });
      const mine = await machine.answer(value ?? "", actionId === "yes", { who });
      await thread?.post(mine ? `${words[actionId as "yes" | "no"]} ✓` : words.over);
    },
  });
  /** While one builds, nothing may leave, so nobody would get an answer. */
  const hear = async (channel: string, request: Request): Promise<Response> =>
    bot.has(channel) && !show
      ? bot.take(channel, request)
      : new Response("Nobody listens here.", { status: 404 });
  return { answer, hear };
}
