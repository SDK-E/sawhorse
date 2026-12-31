import { field, model, z, type Model } from "sawhorse";

/** Who wrote it, as far as the letter itself says. Only `person` waits for an answer. */
export const KINDS = [
  "person",
  /** A machine answered or told something: out of office, a receipt, no-reply. Never answer it. */
  "automatic",
  /** A mail of ours didn't arrive: `failed` says which. */
  "bounce",
  /** To everybody on a list, such as a newsletter. */
  "list",
  /** The mail server took it for spam. */
  "spam",
  /** This project sent it itself, and it came back. */
  "own",
  /** Nobody could read it. It lies in the folder Unreadable of the mailbox. */
  "unreadable",
] as const;

const ofMail = {
  kind: field.choice(...KINDS),
  /** What stands on the letter. Anybody can write any name there: it is no proof of who somebody is. */
  from: field.text().default(""),
  /** Where an answer goes: often `from`, but a form on a website writes for somebody else. */
  replyTo: field.text().default(""),
  /** The name that belongs to it. */
  name: field.text().default(""),
  /** The mail server confirmed that it comes from the house of `from`. */
  proved: field.boolean(),
  /** All addresses it was for. First the one it came in by. */
  to: field.list(field.text()),
  subject: field.text().default(""),
  /** What is new in it, without the mail it answers. `whole` has all. */
  text: field.longText().default(""),
  whole: field.longText().default(""),
  /** Its own number, and those of the mails it answers, the nearest first. */
  number: field.text().default(""),
  answers: field.list(field.text()),
  sent: field.time(),
  /** Of a bounce: who didn't get it, whether it is for good, and what was sent. */
  failed: z
    .object({
      to: z.string(),
      forGood: z.boolean(),
      why: z.string(),
      number: z.string(),
      replyTo: z.string(),
    })
    .optional(),
  /** Files that weren't kept, by name: programs, and what was too much. */
  left: field.list(field.text()),
  /** The same mail has the same mark, however often it comes. */
  mark: field.text(),
};

/** A mail that came in. Only the project reads these: listen for `receivedMail.created()` and make something of it. */
export const receivedMail: Model<typeof ofMail> = model({
  name: "received-mail",
  description: "A mail that somebody wrote to the project",
  fields: ofMail,
  read: [],
  write: [],
  unique: ["mark"],
});

const ofFile = {
  mail: field.link(receivedMail) as z.ZodString,
  file: field.file(),
  name: field.text(),
  /** It stands in the middle of the text, such as a picture of a screen. */
  inline: field.boolean(),
};

/** What was attached to it. Put its `file` in a record of yours, and whoever may read that may have it. */
export const receivedFile: Model<typeof ofFile> = model({
  name: "received-file",
  description: "Something attached to a mail",
  fields: ofFile,
  read: [],
  write: [],
});

export type ReceivedMail = Awaited<ReturnType<typeof receivedMail.get>>;
