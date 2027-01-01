import { asProject, start } from "@sdk-e/sawhorse-core";
import type { Action, Call, Context, Machine } from "@sdk-e/sawhorse-core";
import { wordsOf } from "@sdk-e/sawhorse-core/part";
import { mailOf } from "./outside.ts";
import { address, choiceOf, notification, quietFor, seen, type Told } from "./models.ts";
import { notify, TELL, type Given, type Message } from "./notify.ts";
import { inner, wayTo, wordsFor, type Here, type Way } from "./options.ts";

/** Of the `notification-address` it has the id. A mail address has none, and the language of its reader. */
type Place = { channel: string; to: string; id?: string; language?: string | undefined };
type Due = { id: string; language?: string | undefined };

/** False: this way leads nowhere any more. */
async function send(here: Here, place: Place, told: Told, key: string, context: Context) {
  const { channel, to, id, language } = place;
  if (here.show) here.show(`${channel} to ${told.owner}: ${told.title}`);
  else if (!id) await here.mail?.(mailOf(here, wordsFor(here, language), told, to, key));
  else if ((await wayTo(here, channel)?.execute({ ...told, to, key }, context)) === false) {
    await asProject(() => address.remove(id));
    return false;
  }
  return true;
}

/** What there is to send now, and all ways to this person that they didn't turn off: the newest first, mail last. */
async function plan(here: Here, { id, language: known }: Due) {
  const { machine, mail, show, emailOf } = here;
  const found = await seen(machine, async () => {
    const [told] = await notification.list({ where: { id } });
    if (!told || told.read) return undefined;
    // A phone is theirs in all their organizations: `7@one` and `7@two` are both 7.
    const person = told.owner.split("@")[0]!;
    const all = await address.list({ where: { owner: { has: person } } });
    const ways: Place[] = all.filter(
      ({ owner, channel }) => owner.split("@")[0] === person && wayTo(here, channel),
    );
    return { ...told, told, ways, wish: await choiceOf(told.owner) };
  });
  if (!found) return undefined;
  const { told, ways, wish, owner, kind = "", required, channels } = found;
  // Asked once the reading above is over: a database inside the process has one connection.
  const email = owner.startsWith("mail:") ? owner.slice(5) : await emailOf?.(owner);
  const language = known ?? (await here.languageOf?.(owner));
  if (email && (mail || show)) ways.push({ channel: "mail", to: email, language });
  const isOff = ({ channel }: Place) =>
    !required && [kind, channel, `${kind}:${channel}`].some((one) => wish.off?.includes(one));
  const open = ways.filter((way) => channels?.includes(way.channel) !== false && !isOff(way));
  return { told, open, quiet: told.urgent ? 0 : quietFor(wish, new Date()) };
}

/** The first channel that gets through, or all. What got through is known, so only the rest is tried again. */
async function goThrough(ways: Place[], all: boolean, go: (place: Place) => Promise<boolean>) {
  const reached: string[] = [];
  let trouble: Error | undefined;
  for (const way of ways) {
    if (!all && reached.length > 0 && !reached.includes(way.channel)) continue;
    try {
      if (await go(way)) reached.push(way.channel);
    } catch (error) {
      trouble ??= error as Error;
    }
  }
  if (trouble && (all || reached.length === 0)) throw trouble;
  return { reached, trouble: trouble?.message };
}

/** Tried again for about an hour: after 1 second, 2, 4 and so on. */
const deliverOf = (here: Here) =>
  inner("deliver-notification", 11, async (due: Due, context) => {
    const planned = await plan(here, due);
    if (!planned) return undefined;
    const { told, open, quiet } = planned;
    if (quiet > 0) await context.sleep(`quiet at ${new Date().toISOString()}`, quiet);
    if (told.question && !(await isOpen(here.machine, told.question))) return undefined;
    return goThrough(open, !!told.channels, (place) =>
      context.step(`${place.channel} ${place.id ?? place.to}`, (key) =>
        send(here, place, told, key, context),
      ),
    );
  });

const ownersOf = async ({ having }: Here, to: Exclude<Given["to"], string>): Promise<string[]> =>
  "email" in to ? [`mail:${to.email}`] : ((await having?.(to.role, to.of)) ?? []);

/** From a word of the project to a message on somebody's phone. */
export function sendingOf(here: Here): Action[] {
  const deliver = deliverOf(here);
  const execute: Action<Given>["execute"] = async ({ to, in: other = {}, ...message }, context) => {
    const known = typeof to === "object" && "email" in to ? to.language : undefined;
    const languageOf = async (one: string) => known ?? here.languageOf?.(one);
    const all = await context.step("who", async () => {
      const owners = typeof to === "string" ? [to] : await ownersOf(here, to);
      return Promise.all(owners.map(async (one) => [one, await languageOf(one)] as const));
    });
    await asProject(async () => {
      for (const [owner, language = ""] of all) {
        const old = { owner, about: message.about ?? "", read: false };
        for (const { id } of await notification.list({ where: old })) await notification.remove(id);
        const { id } = await notification.create({ ...message, ...other[language], owner });
        await start(deliver, { id, language: known });
      }
    });
  };
  return [{ ...TELL, execute }, deliver, askingOf(here)];
}

/** A question is a row that begins by waiting. Each becomes a call of its own in the same transaction, so none is forgotten. */
export const HEAR_QUESTIONS = `select pg_advisory_xact_lock(7295); create schema if not exists messages;
create or replace function messages.asked() returns trigger language plpgsql security definer set search_path = pg_catalog as $$ begin
  perform sawhorse.note('tell-question', new.id::text, jsonb_build_object('id', new.id::text), null); return null; end $$;
create or replace trigger asked after insert on sawhorse.call for each row
  when (new.status = 'waiting' and new.name like '%:%') execute function messages.asked();`;

export const isOpen = async (machine: Machine, id: string): Promise<boolean> =>
  (await machine.get(id))?.status === "waiting";

const said = (one: unknown) => (typeof one === "string" ? one : JSON.stringify(one));
const line = ([key, value]: unknown[]) => `${wordsOf(String(key))}: ${said(value)}`;
/** What there is to decide, a line for each thing. */
function inWords(shown: unknown): string {
  const all = typeof shown === "object" ? Object.entries(shown ?? {}) : [["it", shown]];
  return all.map(line).join("\n").slice(0, 1000);
}

/** The conversation that it all began in: whoever listens in one starts `answer-message` for what is said there. */
async function heardIn(here: Here, call: Call): Promise<{ way: Way; thread: string } | undefined> {
  const above = call.parent && (await here.machine.get(call.parent));
  if (above) return heardIn(here, above);
  if (call.name !== "answer-message") return undefined;
  const { channel, thread } = call.input as { channel: string; thread: string };
  const way = wayTo(here, channel);
  return way && { way, thread };
}

function aboutOf(name: string): string {
  const [call = "", part = ""] = name.split(":");
  return wordsOf(["ask", "again"].includes(part) ? call : part);
}

/** Whatever waits for a yes is told to whoever may say it, without a word from the project. */
const askingOf = (here: Here) =>
  inner("tell-question", 3, async ({ id }: { id: string }, context) => {
    const { machine, patience = 60_000 } = here;
    const question = (await machine.get(id))!;
    const { name, input, who, asks } = question;
    const { asks: asking } = wordsFor(here, await here.languageOf?.(who ?? ""));
    const title = `${asking}: ${aboutOf(name)}`.slice(0, 200);
    const shown = { title, text: inWords(input), question: id };
    const heard = asks ? undefined : await heardIn(here, question);
    if (heard) {
      const { way, thread } = heard;
      return context.step("ask", async (key) => way.execute({ ...shown, thread, key }, context));
    }
    // Whoever asked is most likely still looking at the page, where the question is.
    if (!asks) await context.sleep("first the page", patience);
    const to = asks ? { role: asks, ...(who && { of: who }) } : who;
    if (!to || !(await isOpen(machine, id))) return undefined;
    return notify(to, { ...shown, kind: "questions" } as Message);
  });
