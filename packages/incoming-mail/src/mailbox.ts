import type { FetchMessageObject, ImapFlow } from "imapflow";

/** Where a mail goes in the mailbox once it was kept, and where one that nobody could read. */
const TAKEN = "Taken";
const UNREADABLE = "Unreadable";
/** Of a bigger mail only the beginning is read, with its text. The mail itself stays whole in the mailbox. */
const BIGGEST = 40_000_000;
/** At one time. The rest a minute later. */
const MANY = 100;

/** `imaps://user:password@mail.example/Support`. Without a folder: the inbox. */
export function addressOf(mailbox: string) {
  const { protocol, hostname, port, username, password, pathname } = new URL(mailbox);
  const secure = protocol === "imaps:";
  return {
    host: hostname,
    port: Number(port) || (secure ? 993 : 143),
    secure,
    auth: { user: decodeURIComponent(username), pass: decodeURIComponent(password) },
    folder: decodeURIComponent(pathname.slice(1)) || "INBOX",
  };
}

async function open(mailbox: string): Promise<{ client: ImapFlow; folder: string }> {
  const { ImapFlow: Client } = await import("imapflow");
  const { folder, ...where } = addressOf(mailbox);
  const client = new Client({ ...where, logger: false, disableAutoIdle: true });
  // What goes wrong is thrown where we wait for it too.
  client.on("error", () => {});
  await client.connect();
  return { client, folder };
}

/**
 * Hands over every mail that lies in the folder, the oldest first. One that was kept moves to the folder Taken, so
 * what still lies there after a crash is only what nobody has kept. After `days` it is thrown away there.
 */
export async function emptyMailbox(
  mailbox: string,
  days: number,
  keep: (raw: Uint8Array, mail: Pick<FetchMessageObject, "uid">) => Promise<{ kind: string }>,
): Promise<number> {
  const { client, folder } = await open(mailbox);
  let trouble: unknown;
  try {
    const folders = (await client.list()).map(({ path }) => path);
    for (const one of [TAKEN, UNREADABLE])
      if (!folders.includes(one)) await client.mailboxCreate(one);
    await client.mailboxOpen(folder);
    const uids = ((await client.search({ all: true }, { uid: true })) || []).slice(0, MANY);
    for (const uid of uids) {
      const what = { source: { start: 0, maxLength: BIGGEST } };
      const mail = await client.fetchOne(String(uid), what, { uid: true });
      if (!mail || !mail.source) continue;
      try {
        const { kind } = await keep(mail.source, mail);
        await client.messageMove(String(uid), kind === "unreadable" ? UNREADABLE : TAKEN, {
          uid: true,
        });
      } catch (error) {
        // The others don't wait for this one.
        trouble ??= error;
      }
    }
    await client.mailboxOpen(TAKEN);
    const before = new Date(Date.now() - days * 86_400_000);
    await client.messageDelete({ before }, { uid: true });
    if (trouble) throw trouble;
    return uids.length;
  } finally {
    await client.logout().catch(() => client.close());
  }
}
