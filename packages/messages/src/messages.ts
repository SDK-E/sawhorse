import type { Action, Model } from "@sdk-e/sawhorse-core";
import { address, choice, notification, seen } from "./models.ts";
import { WORDS, wordsFor, type Here, type MessagesOptions, type Way } from "./options.ts";
import { connected, ownOf, stop } from "./own.ts";
import { keysOf, makeKeys, push, safe, WORKER } from "./outside.ts";
import { askingOf, HEAR_QUESTIONS, isOpen, sendingOf } from "./send.ts";

/** Tells people what happened, and listens where they are. */
export async function createMessages(options: MessagesOptions) {
  const ways = () => [inPush, ...(options.ways?.() ?? [])];
  const here: Here = { ...options, ways };
  const inPush: Way = { kind: "way", name: "push", execute: (told) => push(here, told) };
  await here.machine.rows(HEAR_QUESTIONS);
  return {
    /** For `machine.apply`, and for whatever lists what the project remembers. */
    models: [notification, address, choice] as Model[],
    /** For the machine's `find`. Those of the kind `action` are for pages too. */
    actions: [
      askingOf(here),
      ...sendingOf(here),
      ...ownOf(here),
      connected,
      stop,
      makeKeys,
    ] as Action[],
    /** Answers all below `/api/messages/`, before anything asks who it is: a mail has no cookie. */
    async handler(request: Request): Promise<Response> {
      const [first = "", second = ""] = new URL(request.url).pathname.split("/").slice(3);
      if (first === "worker.js") return new Response(WORKER, { headers: SCRIPT });
      if (first === "push") return Response.json({ key: (await keysOf(here)).publicKey });
      return pageOf(here, first, second, request.method === "POST");
    },
  };
}
const SCRIPT = { "content-type": "text/javascript", "cache-control": "no-cache" };
const PAGE = {
  "content-type": "text/html; charset=utf-8",
  "cache-control": "no-store",
  "content-security-policy":
    "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'",
};

/** The page of one message, for whoever holds it. Opening it does nothing: programs open links in mails too. */
async function pageOf(here: Here, id: string, what: string, act: boolean): Promise<Response> {
  const { machine } = here;
  const press = (where: string, says: string) =>
    `<form method="post" action="/api/messages/${id}/${where}"><button>${safe(says)}</button></form>`;
  const [found] = await seen(machine, () => notification.list({ where: { id } }));
  if (!found) return show(WORDS.over);
  const { title, text: more, question, kind, owner } = found;
  const words = await wordsFor(here, owner);
  if (what === "stop") {
    if (!act) return show(title, press("stop", words.stop));
    await machine.start(stop, { owner, off: kind ? `${kind}:mail` : "mail" }, { who: null });
    return show(words.done);
  }
  if (!question || !(await isOpen(machine, question))) return show(words.over);
  if (!act || !(what === "yes" || what === "no"))
    return show(title, `<p>${safe(more)}</p>${press("yes", words.yes)}${press("no", words.no)}`);
  const mine = await machine.answer(question, what === "yes", { who: owner });
  return show(mine ? `${words[what]} ✓` : words.over);
}

const HEAD = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>:root{color-scheme:light dark}body{font:17px/1.5 system-ui,sans-serif;max-width:32em;margin:12vh auto;padding:0 24px}p{white-space:pre-line}h1{font-size:22px}form{display:inline-block;margin:8px 8px 0 0}button{font:inherit;min-height:44px;padding:0 20px;border-radius:8px}</style>`;
const show = (title: string, body = "") =>
  new Response(`${HEAD}<title>${safe(title)}</title><h1>${safe(title)}</h1>${body}`, {
    headers: PAGE,
  });
