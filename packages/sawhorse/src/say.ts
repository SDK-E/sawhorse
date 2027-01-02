import type { Machine } from "@sdk-e/sawhorse-core";
import { setReader } from "@sdk-e/sawhorse-helpers";
import { languageNow, poolOf, speaking, usualZone } from "@sdk-e/sawhorse-core/part";
import { readerIn, translatorFor, spoken, wordsIn, type Words } from "./words.ts";

/** The words of the project for whoever asks: `say(words).tooLate`. Works on the server. */
export const say = <W extends Words>(words: W): W => wordsIn(words, languageNow() ?? spoken[0]!);

// The helpers speak to whoever asks for an action, or gets a message.
setReader(() => {
  const language = languageNow();
  const reader = { ...readerIn(language ?? spoken[0]!), zone: usualZone() };
  return language ? reader : { ...reader, isUsual: true };
});

type Told = { title: string; text?: string | undefined };
/** A message in each language of the project, so that everybody reads it in their own. */
export function inEach<M extends Told>(message: M | (() => M)): M & { in?: Record<string, Told> } {
  const told = (language: string): M => {
    const one = typeof message === "function" ? speaking(language, message) : message;
    const { title, text } = one;
    const theirs = translatorFor(language);
    return { ...one, title: theirs(title), ...(text && { text: theirs(text) }) };
  };
  const [first, ...others] = spoken;
  const more = others.map((one) => {
    const { title, text } = told(one);
    return [one, { title, ...(text && { text }) }];
  });
  return { ...told(first!), ...(more[0] && { in: Object.fromEntries(more) }) };
}

/** The last language of each person, so that the database isn't asked each time. */
const seen = new Map<string, string>();
/** Stores which language somebody reads, for messages that are sent to them later. */
export async function remember(machine: Machine, who: string, request: Request): Promise<void> {
  const language = spoken.find((one) => one === request.headers.get("x-language"));
  const [person = ""] = who.split("@");
  if (!spoken[1] || !language || seen.get(person) === language) return;
  await poolOf(machine).query(
    "insert into sawhorse.language values ($1, $2) on conflict (who) do update set language = $2",
    [person, language],
  );
  if (seen.size > 10_000) seen.clear();
  seen.set(person, language);
}
