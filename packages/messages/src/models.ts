import { asProject, field, model, type Machine } from "@sdk-e/sawhorse-core";
import { z } from "zod";

const link = z.string().regex(/^(\/(?!\/)|https?:\/\/)/, "It begins with / or https://");
const clock = z.string().regex(/^(([01]\d|2[0-3]):[0-5]\d)?$/, "A time is 22:00");

/** What a person was told. Theirs alone, the newest first: `useList(notification)`. */
export const notification = model({
  name: "notification",
  description: "Something this person was told.",
  fields: {
    title: z.string().min(1).max(200),
    text: field.longText().optional(),
    /** Where it leads: a page of the project, or an address. */
    url: link.optional(),
    /** What sort of message it is, so that a person can turn it off: `"late-tool"`. */
    kind: field.text().optional(),
    /** What it is about: `"loan-12"`. A new one takes the place of one that wasn't read. */
    about: field.text().optional(),
    /** All of these: `["mail", "push"]`. `[]`: only the inbox. Left out: the first that reaches them. */
    channels: field.list(field.text()).optional(),
    /** Also in quiet hours. */
    urgent: field.boolean(),
    /** Also when they turned it off. For what they must know, not for news. */
    required: field.boolean(),
    /** In whose name its mail comes, and where an answer to it goes. Left out: the project's own. */
    sender: field.text().max(100).optional(),
    replyTo: z.email().optional(),
    /** The question that waits for this person. */
    question: field.text().optional(),
    read: field.boolean(),
  },
});

/** Where else a person can be reached: a browser that takes push, an account of a chat. */
export const address = model({
  name: "notification-address",
  fields: { channel: field.text(), to: field.longText() },
  unique: [["channel", "to"]],
});

/** What a person wants to hear, and when. One record each. */
export const choice = model({
  name: "notification-choice",
  fields: {
    /** A kind, a channel, or both: `"news"`, `"push"`, `"news:mail"`. */
    off: field.list(field.text()).default([]),
    quietFrom: clock.optional(),
    quietTo: clock.optional(),
    timeZone: field.text().optional(),
  },
});
export type Told = Awaited<ReturnType<typeof notification.get>>;
export type Choice = Partial<Awaited<ReturnType<typeof choice.get>>>;

/** Reads anybody's, and lets go of the database at once. */
export const seen = <T>({ read }: Machine, work: () => Promise<T>): Promise<T> =>
  read({ who: null }, () => asProject(work));
export const choiceOf = async (owner: string): Promise<Choice> =>
  (await choice.list({ where: { owner }, limit: 1 }))[0] ?? {};

/** Changes what somebody chose. */
export const choose = (owner: string, values: object, off: string[] = []): Promise<unknown> =>
  asProject(async () => {
    const { id, off: before = [] } = await choiceOf(owner);
    const next = { off: [...new Set([...before, ...off])], ...values };
    return id ? choice.change(id, next) : choice.create({ ...next, owner });
  });

const DAY = 86_400_000;
const since = (time: string): number => Date.parse(`1970-01-01T${time}Z`);
/** How long these quiet hours still last, in milliseconds. Not above 0: it isn't quiet now. */
export function quietFor({ quietFrom, quietTo, timeZone = "UTC" }: Choice, at: Date): number {
  if (!quietFrom || !quietTo) return 0;
  const now = at.toLocaleTimeString("en-GB", { timeZone, timeStyle: "short" });
  const left = (since(quietTo) - since(now) + DAY) % DAY;
  const all = (since(quietTo) - since(quietFrom) + DAY) % DAY;
  return left <= all ? left - (at.getTime() % 60_000) : 0;
}
