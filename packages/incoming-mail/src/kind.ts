import type { KINDS } from "./models.ts";

export type Kind = (typeof KINDS)[number];
/** What stands on the envelope and on the letter, each by its name in small letters. */
export type Heads = (name: string) => string;
export interface Letter {
  heads: Heads;
  from: string;
  replyTo: string;
  to: string[];
  number: string;
  /** The project's own address: `tools.example`. */
  home: string;
}

const MACHINE = /^(mailer-daemon|postmaster|no-?reply|do-?not-?reply|bounces?)([+.@-]|$)/i;
const REPORT = /multipart\/report/i;

function isBounce({ heads, from }: Letter): boolean {
  const type = heads("content-type");
  if (REPORT.test(type)) return /delivery-status/i.test(type);
  return heads("x-failed-recipients") !== "" || /^(mailer-daemon|postmaster)@/i.test(from);
}

/** A list says so, but so does a group of colleagues with one address: that one stands among those it was written to. */
function isList({ heads, to }: Letter): boolean {
  const id = /<?([^<>\s]+)>?\s*$/.exec(heads("list-id"))?.[1]?.toLowerCase() ?? "";
  if (to.some((one) => one.replace("@", ".") === id)) return false;
  return id !== "" || heads("list-unsubscribe") !== "" || /list/i.test(heads("precedence"));
}

function isAutomatic({ heads, from, replyTo }: Letter): boolean {
  const auto = heads("auto-submitted");
  return (
    (auto !== "" && !/^no\b/i.test(auto)) ||
    REPORT.test(heads("content-type")) ||
    /method="?reply/i.test(heads("content-type")) ||
    /auto_reply|bulk|junk/i.test(heads("precedence")) ||
    ["x-autoreply", "x-autorespond", "x-auto-reply"].some((name) => heads(name) !== "") ||
    heads("return-path") === "<>" ||
    // A form on a website writes from no-reply for somebody, and says who.
    MACHINE.test(replyTo || from)
  );
}

const isSpam = ({ heads }: Letter): boolean =>
  ["x-spam-status", "x-spam-flag", "x-spam"].some((name) => /^\s*(yes|true)\b/i.test(heads(name)));

/** Who wrote this, by what mail servers and mail programs write on it. Never by its subject. */
export function kindOf(letter: Letter): Kind {
  if (letter.number.toLowerCase().endsWith(`@${letter.home}>`)) return "own";
  if (isBounce(letter)) return "bounce";
  if (isSpam(letter)) return "spam";
  if (isAutomatic(letter)) return "automatic";
  return isList(letter) ? "list" : "person";
}

/** Whether our own mail server found that it comes from the house it names. What other servers wrote may be made up. */
export function isProved(said: string, server: string): boolean {
  const [by = "", ...results] = said.split(";");
  return (
    server !== "" &&
    by.trim().split(/\s/)[0]!.toLowerCase() === server.toLowerCase() &&
    results.some((one) => /^\s*dmarc\s*=\s*pass\b/i.test(one))
  );
}
