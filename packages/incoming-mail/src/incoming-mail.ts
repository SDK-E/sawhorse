import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { asProject, job, SawhorseError, tool, z, type Action, type AddOn } from "sawhorse";
import { addressOf, emptyMailbox } from "./mailbox.ts";
import { receivedFile, receivedMail } from "./models.ts";
import { readingWith, takeMail } from "./take.ts";

/** Where mails come from, and what is kept of them. */
export interface IncomingMailOptions {
  /** The mailbox that is emptied every minute: `imaps://user:password@mail.example`. Left out: `INCOMING_MAILBOX` in the environment. */
  mailbox?: string | undefined;
  /** What a mail server says when it hands a mail over to `/api/incoming-mail`. Left out: `INCOMING_MAIL_KEY`. */
  key?: string | undefined;
  /** The mail server whose word on who wrote a mail counts, as it names itself there. Left out: the one of the mailbox. */
  server?: string | undefined;
  /** For how many days a mail is kept. What you made of it stays. Left out: 30. */
  days?: number;
  /** Endings of files that aren't kept: `["exe"]`. Left out: all that run something when opened. */
  refused?: readonly string[];
  /** The biggest mail that is taken over the line, in bytes. Left out: 40 MB. */
  maxSize?: number;
}

/** A mail with its papers, as most servers let through. */
const LARGEST = 40_000_000;
const markOf = (text: string) => createHash("sha256").update(text).digest();
/** `Bearer key`, or the key as a password, which is all that some mail servers can say. */
function saysKey(header: string | null, key: string): boolean {
  const [how = "", said = ""] = (header ?? "").split(" ");
  const given = how.toLowerCase() === "basic" ? atob(said).split(":").slice(1).join(":") : said;
  return timingSafeEqual(markOf(given), markOf(key));
}

/** Old mails go. What the project made of them stays, with its files. */
const forgetOf = (days: number) =>
  job({
    name: "forget-received-mails",
    description: "Throws away old mails",
    schedule: "every day at 3:20",
    execute: () =>
      asProject(async () => {
        const below = new Date(Date.now() - days * 86_400_000).toISOString();
        let gone = 0;
        for await (const { id } of receivedMail.each({ where: { created: { below } } })) {
          await receivedMail.remove(id);
          gone++;
        }
        return gone;
      }),
  });

const readingOf = (mailbox: string, days: number) =>
  job({
    name: "read-mailbox",
    description: "Takes in the mails that came",
    schedule: "every minute",
    execute: (_, { step }) =>
      emptyMailbox(mailbox, days, (raw, { uid }) => step(`mail ${uid}`, () => takeMail(raw))),
  });

/** Mails that lie in the memory of this program until they are kept. Whoever sent one waits for that, and else sends it again. */
function doorOf() {
  const waiting = new Map<string, { raw: Uint8Array; to: string | undefined }>();
  const take = tool({
    name: "take-handed-mail",
    description: "Takes in a mail that a mail server hands over",
    // Of several programs only one has it: the others say no, and it is the next one's turn.
    retries: 6,
    inputSchema: z.object({ ticket: z.string() }),
    execute: ({ ticket }) => {
      const mail = waiting.get(ticket);
      if (!mail) throw new Error("This mail came to another program.");
      return takeMail(mail.raw, mail.to);
    },
  });
  return { waiting, take };
}

/** Mails become records: `addOns: [incomingMail()]`. Then listen for `receivedMail.created()`. */
export const incomingMail = (options: IncomingMailOptions = {}): AddOn => ({
  name: "incoming-mail",
  maxSize: options.maxSize ?? LARGEST,
  begin({ machine, url, show }) {
    const { days = 30, maxSize = LARGEST, refused } = options;
    const mailbox = options.mailbox ?? process.env["INCOMING_MAILBOX"];
    const key = options.key ?? process.env["INCOMING_MAIL_KEY"];
    const server = options.server ?? (mailbox ? addressOf(mailbox).host : "");
    readingWith({ home: new URL(url).hostname, server, refused });
    const { waiting, take } = doorOf();
    const answer = async (request: Request): Promise<Response> => {
      // While one builds, everybody at this computer may hand one over.
      if (request.method !== "POST" || !(key || show))
        throw new SawhorseError("not_found", "Nobody takes mails here.");
      if (key && !show && !saysKey(request.headers.get("authorization"), key))
        throw new SawhorseError("unauthenticated", "The key is wrong.");
      const raw = new Uint8Array(await request.arrayBuffer());
      if (raw.length === 0 || raw.length > maxSize)
        throw new SawhorseError("invalid_input", "This mail is empty or too big.", {
          status: raw.length ? 413 : 400,
        });
      const ticket = randomUUID();
      waiting.set(ticket, { raw, to: new URL(request.url).searchParams.get("to") ?? undefined });
      try {
        const { id } = await machine.start(take as Action, { ticket }, { who: null });
        const { status, output } = await machine.settled(id);
        if (status !== "done")
          throw new SawhorseError("incoming-mail.not_kept", "It wasn’t kept. Send it again.", {
            status: 503,
          });
        return Response.json(output);
      } finally {
        waiting.delete(ticket);
      }
    };
    // While one builds, nothing is taken out of a real mailbox.
    const reading = mailbox && !show ? [readingOf(mailbox, days)] : [];
    return {
      things: [receivedMail, receivedFile, take, forgetOf(days), ...reading] as Action[],
      answer,
    };
  },
});
