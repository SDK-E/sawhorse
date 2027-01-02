import { SawhorseError } from "@sdk-e/sawhorse-core";
import type { Told } from "./models.ts";
import { inner, wordsFor, type Words, type Here, type Mail, type Telling } from "./options.ts";

const SAFE: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
export const safe = (text = ""): string => text.replace(/[&<>"]/g, (one) => SAFE[one]!);

const [LIST, POST] = ["List-Unsubscribe", "List-Unsubscribe-Post"];
const headsOf = (id: string, replyTo?: string, stop?: string | false): Record<string, string> => ({
  "Message-ID": id,
  // Nobody has to hear that somebody is on holiday.
  "X-Auto-Response-Suppress": "OOF, AutoReply",
  ...(replyTo && { "Reply-To": replyTo }),
  ...(stop && { [LIST]: `<${stop}>`, [POST]: "List-Unsubscribe=One-Click" }),
});

/** The mail of a message. The same key gives the same mail, so a program that gets it twice shows it once. */
export function mailOf({ url }: Here, words: Words, told: Told, to: string, key: string): Mail {
  const { title, text, question, sender, replyTo } = told;
  const own = `${new URL(url).origin}/api/messages/${told.id}`;
  const link = question ? own : told.url && new URL(told.url, url).href;
  const press = question ? words.answer : words.open;
  const stop = !told.required && !question && `${own}/stop`;
  const lines = [title, text, link && `${press}: ${link}`, stop && `${words.stop}: ${stop}`];
  const button = `<p><a href="${safe(link)}" style="display:inline-block;padding:10px 18px;border-radius:8px;background:#111;color:#fff;text-decoration:none">${safe(press)}</a></p>`;
  const small = `<p style="font-size:13px"><a href="${stop}" style="color:#666">${safe(words.stop)}</a></p>`;
  return {
    to,
    ...(sender && { sender }),
    subject: title.replace(/\s+/g, " "),
    text: lines.filter(Boolean).join("\n\n"),
    html: `<div style="font:16px/1.5 system-ui,sans-serif;max-width:34em;margin:auto;padding:24px"><h1 style="font-size:20px">${safe(title)}</h1><p style="white-space:pre-line">${safe(text)}</p>${link ? button : ""}${stop ? small : ""}</div>`,
    headers: headsOf(`<${key}@${new URL(url).hostname}>`, replyTo, stop),
  };
}

const NO_SERVER =
  "No mail leaves, so nobody can sign in: smtp() got no address. Put SMTP_URL where the other settings are: smtps://user:password@mail.example.";
/** Mails over any mail server: `smtp("smtps://user:password@mail.example")`. */
export function smtp(address: string) {
  const open = async () => {
    if (!address) throw new SawhorseError("not_configured", NO_SERVER);
    return (await import("nodemailer")).createTransport(address);
  };
  let post: ReturnType<typeof open> | undefined;
  const send = async (mail: Mail & { from: string }): Promise<void> =>
    void (await (await (post ??= open())).sendMail(mail));
  return Object.assign(send, { missing: address ? undefined : NO_SERVER });
}

const newKeys = async () => (await import("web-push")).generateVAPIDKeys();
/** What says to a browser that it is us: made once, the first time somebody wants push, and kept as what this call gave. */
export const makeKeys = inner("make-push-keys", 3, newKeys);
export async function keysOf({ machine }: Here) {
  const { id } = await machine.start(makeKeys, null, { who: null, key: "the only ones" });
  return (await machine.settled(id)).output as { publicKey: string; privateKey: string };
}

/** False: this browser doesn't take it any more. */
export async function push(here: Here, told: Telling): Promise<boolean> {
  const { to = "", id, title, text, url, about = id, question, urgent } = told;
  const { yes, no } = await wordsFor(here, told.owner ?? "");
  const payload = JSON.stringify({ id, title, text, url, about, words: question && { yes, no } });
  const how = {
    vapidDetails: { subject: here.url, ...(await keysOf(here)) },
    TTL: 259_200, // three days
    urgency: urgent ? ("high" as const) : ("normal" as const),
  };
  const { generateRequestDetails: sealed } = await import("web-push");
  const { endpoint, ...sent } = sealed(JSON.parse(to), payload, how);
  const { ok, status } = await fetch(endpoint, { ...sent, redirect: "error" } as RequestInit);
  if (!ok && status !== 404 && status !== 410) throw new Error(`The push service said ${status}.`);
  return ok;
}

/** What runs in the browser while no page is open. The same `about` takes the place of the one before. */
export const WORKER = `self.addEventListener("push", (event) => {
  const { title, text: body, about: tag, words = {}, ...data } = event.data.json();
  const actions = Object.entries(words).map(([action, title]) => ({ action, title }));
  event.waitUntil(self.registration.showNotification(title, { body, tag, data, actions }));
});
self.addEventListener("notificationclick", (event) => {
  const own = "/api/messages/" + event.notification.data.id;
  event.notification.close();
  event.waitUntil(event.action ? fetch(own + "/" + event.action, { method: "POST" })
    : self.clients.openWindow(event.notification.data.url || own));
});
`;
