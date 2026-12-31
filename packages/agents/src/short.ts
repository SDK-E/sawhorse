import type { ModelMessage } from "ai";
import { rowOf } from "./money.ts";
import { readyModels, type Model } from "./model.ts";

/** Above this a talk is shortened, however much the model can read: all of it is paid again with each thought. */
const MOST = 150_000;
/** Of a model nobody knows. */
const UNKNOWN = 60_000;

/** So many tokens a talk may have, for each of the models that may be asked. */
export async function roomOf(model?: Model): Promise<number> {
  const rows = await Promise.all(readyModels(model).map(({ name }) => rowOf(name)));
  return Math.min(MOST, ...rows.map((row) => (row?.[4] ?? UNKNOWN) * 0.6));
}

const tokensOf = (messages: readonly ModelMessage[]): number => JSON.stringify(messages).length / 3;

/** Cuts what a tool gave where it is longer than a quarter of the room. */
export async function clipped(message: ModelMessage, room: number): Promise<ModelMessage> {
  const most = Math.floor((room / 4) * 3);
  if (JSON.stringify(message).length < most) return message;
  const { mapToolResults } = await import("ai");
  const [cut] = mapToolResults([message], ({ output }) => {
    const text = "value" in output ? JSON.stringify(output.value) : "";
    if (text.length <= most) return;
    const more = `… Cut here: ${text.length - most} letters more. Ask for less at once.`;
    return { type: "text", value: text.slice(0, most) + more };
  });
  return cut!;
}

/** What can be put into fewer words, and the last part, which stays as it is. */
export const split = async (messages: ModelMessage[], room: number) =>
  (await import("ai")).splitMessages({
    messages,
    maxRecentTokens: room / 4,
    countTokens: tokensOf,
    keepCurrentTurn: false,
  });

export const SHORTEN = `This talk gets too long to be read again each time. Write down what is needed to go on, for yourself, in place of all that stands above:
- what was asked, in the words of the one who asked, and what of it is still open
- what was found, done and decided, with each name, number, date and id as it was
- what they like and don't like
Leave out what no longer matters. Write only this, and use no tool.`;

/** Stands in place of all that was said before. */
export const shortOf = (text: string): ModelMessage & { summary: true } => ({
  role: "user",
  content: `What was said until here, in short:\n${text}`,
  summary: true,
});

/** From the last time a talk was put in short. What was before it is in there. */
export const sinceShort = (messages: ModelMessage[]): ModelMessage[] => {
  const at = messages.findLastIndex((one) => "summary" in one);
  return at > 0 ? messages.slice(at) : messages;
};
