import type { Action, Machine } from "@sdk-e/sawhorse-core";
import type { Told } from "./models.ts";

/** What leaves as a mail. */
export interface Mail {
  to: string;
  subject: string;
  text: string;
  html?: string;
  headers?: Record<string, string>;
  /** In whose name it comes, when it isn't the project's: a word before the address. */
  sender?: string;
}
/** All that this package says to people. */
export const WORDS = {
  open: "Open",
  yes: "Approve",
  no: "Refuse",
  answer: "Answer",
  asks: "Needs your yes",
  stop: "No more mails like this",
  over: "This isn't waiting for you, or not any more.",
  done: "Done.",
};
/** What a way gets: the notification, and either `to`, the address that was connected, or `thread`, the conversation it all began in. */
export type Telling = Partial<Told> & {
  title: string;
  to?: string;
  thread?: string;
  /** The same when it is tried again, for a company that knows such keys. */
  key: string;
};
/** An action whose name is the channel: `"slack"`. It gives `false` when nobody is at this address any more. */
export type Way = Action<Telling, boolean | void>;
/** Where the project stands, how it reaches people, and who answers. */
export interface MessagesOptions {
  machine: Machine;
  /** What the project is called. */
  name: string;
  /** Where it stands: `https://tools.example`. Links lead there. */
  url: string;
  /** Sends one mail. Tried again, it has the same `Message-ID`. Left out: no mail. */
  mail?: ((mail: Mail) => Promise<unknown>) | undefined;
  /** The mail address of a person. */
  emailOf?: (who: string) => Promise<string | undefined>;
  /** Everybody with this role. `of`: only in the organization of that person. */
  having?: (role: string, of?: string) => Promise<string[]>;
  /** Ways to reach people beside mail and push, such as a chat. Asked each time. */
  ways?: () => readonly Way[];
  /** Shows what would leave, and nothing leaves. For the time of building. */
  show?: ((what: string) => void) | undefined;
  /** The language of a person, as far as it is known. */
  languageOf?: (who: string) => Promise<string | undefined>;
  /** Says an English sentence in this language. Without a language: in the usual one. */
  say?: (text: string, language?: string) => string;
  /** How long a person is asked on the page alone, before a message goes out. Left out: 60 000 milliseconds. */
  patience?: number;
}
export type Here = MessagesOptions;
export type Words = typeof WORDS;
/** What this package says itself, in the language of this person. */
export async function wordsFor({ languageOf, say }: Here, who: string): Promise<Words> {
  if (!say) return WORDS;
  const language = await languageOf?.(who);
  const all = Object.entries(WORDS).map(([key, text]) => [key, say(text, language)]);
  return Object.fromEntries(all) as Words;
}

export const wayTo = ({ ways }: Pick<Here, "ways">, channel: string): Way | undefined =>
  ways?.().find(({ name }) => name === channel);

/** What we do ourselves: a call like any other, and nothing a page or an agent can begin. */
export const inner = <I, O>(name: string, retries: number, execute: Action<I, O>["execute"]) =>
  ({ kind: "message", name, retries, execute }) as Action<I, O>;
