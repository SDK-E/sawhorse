import { createHash } from "node:crypto";
import type { Address, Attachment, Email } from "postal-mime";
import { isProved, kindOf, type Letter } from "./kind.ts";
import type { ReceivedMail } from "./models.ts";
import { newWords } from "./new-words.ts";

/** What is in a mail, before anything is kept. */
export type Read = Omit<ReceivedMail, "id" | "owner" | "created"> & {
  files: { name: string; content: Blob; inline: boolean }[];
};
export interface Reading {
  /** The project's own address: `tools.example`. */
  home: string;
  /** The mail server whose word counts: `mail.example`. */
  server: string;
  /** For whom it came, when whoever hands it over knows that. */
  to?: string | undefined;
  /** Endings of files that aren't kept. */
  refused: readonly string[];
}

const LONGEST = 100_000;
const MOST_FILES = 50;
/** Beyond it a page is read as plain words: its reader would take too long. */
const DEEPEST = 1_000;
/** The beginning and the end of each part that can hold others. */
const PARTS = /<\/?(?!(?:area|br|col|hr|img|input|link|meta|source|wbr)\b)[a-z]/gi;
/** Smaller pictures in the middle of a text belong to a signature. */
const SMALL = 10_000;
/** What only programs read. */
const SEAL = /pkcs7-signature|pgp-signature|pgp-encrypted|delivery-status/;

/** A database takes no zero byte. */
const clean = (text = ""): string => text.replaceAll("\0", "").replace(/\r\n?/g, "\n");
const short = (text = "", most = 500): string =>
  clean(text).replace(/\s+/g, " ").trim().slice(0, most);
const flat = (all: (Address | undefined)[] = []) => all.flatMap((one) => one?.group ?? [one]);
const mailOf = (one?: { address?: string | undefined }) => short(one?.address, 320).toLowerCase();
/** All numbers of mails in a line: `<a@b> <c@d>`. */
const numbersIn = (line = ""): string[] => line.match(/<[^<>\s]+>/g) ?? [];

/** How far parts of a page stand in each other. People write a few dozen deep. */
function depthOf(html: string): number {
  let now = 0;
  let deepest = 0;
  for (const [tag] of html.matchAll(PARTS)) {
    now = Math.max(0, now + (tag[1] === "/" ? -1 : 1));
    deepest = Math.max(deepest, now);
  }
  return deepest;
}

async function textOf({ text, html }: Email): Promise<string> {
  if (text?.trim() || !html) return clean(text).slice(0, LONGEST);
  if (depthOf(html) > DEEPEST) return clean(html.replace(/(<[^<>]*>)+/g, " ")).slice(0, LONGEST);
  const { convert } = await import("html-to-text");
  const selectors = [
    { selector: "a", options: { hideLinkHrefIfSameAsText: true } },
    { selector: "img", format: "skip" },
    ...["h1", "h2", "h3", "h4", "table"].map((selector) => ({
      selector,
      options: { uppercase: false, uppercaseHeaderCells: false },
    })),
  ];
  const limits = { maxInputLength: 2_000_000 };
  return clean(convert(html, { wordwrap: false, selectors, limits })).slice(0, LONGEST);
}

function fileOf({ filename, mimeType, disposition, contentId, content }: Attachment) {
  const type = mimeType.split("/")[1]?.replace(/^x-|\+.*$/g, "") ?? "";
  const plain = short(filename ?? "", 200).replace(/^.*[/\\]/, "");
  const name = plain || (mimeType === "message/rfc822" ? "mail.eml" : `file.${type}`);
  const inline = disposition !== "attachment" && !!contentId && mimeType.startsWith("image/");
  return { name, inline, content: new Blob([content as ArrayBuffer], { type: mimeType }) };
}

function filesOf(attachments: Attachment[], refused: readonly string[]) {
  const all = attachments
    .filter(({ mimeType }) => !SEAL.test(mimeType))
    .map(fileOf)
    .filter(({ inline, content }) => !inline || content.size >= SMALL);
  const isKept = ({ name, content }: (typeof all)[number]) =>
    content.size > 0 && !refused.includes(name.split(".").at(-1)!.toLowerCase());
  const files = all.filter(isKept).slice(0, MOST_FILES);
  return { files, left: all.filter((one) => !files.includes(one)).map(({ name }) => name) };
}

const wordsOf = (content?: Attachment["content"]): string =>
  content === undefined ? "" : new TextDecoder().decode(content as ArrayBuffer);

/** What a mail server says about a mail that didn't arrive, and what that mail was. */
async function failedOf(
  { attachments, headers }: Email,
  parse: (raw: ArrayBuffer) => Promise<Email>,
) {
  const part = (type: RegExp) => attachments.find(({ mimeType }) => type.test(mimeType))?.content;
  const report = wordsOf(part(/^message\/delivery-status$/));
  const line = (name: string) =>
    new RegExp(`^${name}:\\s*(?:[^;\\n]*;)?\\s*(.+)`, "im").exec(report)?.[1] ?? "";
  const sent = part(/^(message\/rfc822|text\/rfc822-headers)$/);
  const mail = sent === undefined ? undefined : await parse(sent as ArrayBuffer);
  const said = headers.find(({ key }) => key === "x-failed-recipients")?.value;
  return {
    to: short(line("final-recipient") || line("original-recipient") || said).toLowerCase(),
    forGood: /^\s*5/.test(line("status")) || (report === "" && said !== undefined),
    why: short(line("diagnostic-code") || line("status")),
    number: numbersIn(mail?.messageId)[0] ?? "",
    replyTo: mailOf(flat(mail?.replyTo)[0]),
  };
}

/** What stands on it: who wrote, for whom it came, and its number. */
function letterOf(mail: Email, { home, to: by }: Reading): Letter & { by: string } {
  // The first of a name is the one that our own server put on top.
  const heads = (name: string) => mail.headers.find(({ key }) => key === name)?.value ?? "";
  const came =
    ["delivered-to", "x-original-to", "envelope-to"].map(heads).find(Boolean) ??
    /\bfor\s+(<[^<>\s]+>)/i.exec(heads("received"))?.[1];
  const first = mailOf({ address: (by ?? came ?? "").replace(/[<>]/g, "") });
  const all = [first, ...flat([...(mail.to ?? []), ...(mail.cc ?? [])]).map(mailOf)];
  return {
    heads,
    from: mailOf(flat([mail.from])[0]),
    replyTo: mailOf(flat(mail.replyTo)[0]),
    to: [...new Set(all)].filter(Boolean),
    number: numbersIn(mail.messageId)[0] ?? "",
    home,
    by: first,
  };
}

/** Of whoever gets the answer. A form that writes for them has another. */
const nameOf = ({ from, replyTo }: Email, letter: Letter): string | undefined =>
  flat(replyTo)[0]?.name || (letter.replyTo && letter.replyTo !== letter.from ? "" : from?.name);

/** Reads a mail as it came over the line. */
export async function readMail(raw: Uint8Array, how: Reading): Promise<Read> {
  const { default: PostalMime } = await import("postal-mime");
  const parse = (one: Uint8Array | ArrayBuffer) =>
    PostalMime.parse(one, { forceRfc822Attachments: true, maxPartCount: 1000 });
  const mail = await parse(raw);
  const letter = letterOf(mail, how);
  const { heads, from, number } = letter;
  const kind = kindOf(letter);
  const [subject, whole] = [short(mail.subject), await textOf(mail)];
  const sent = Date.parse(mail.date ?? "") || Date.now();
  const signs = [number, letter.by, from, subject, whole, mail.attachments.length];
  const answers = [...numbersIn(mail.inReplyTo), ...numbersIn(mail.references).toReversed()];
  return {
    kind,
    from,
    name: short(nameOf(mail, letter), 200),
    replyTo: letter.replyTo || from,
    proved: isProved(heads("authentication-results"), how.server),
    to: letter.to,
    subject,
    text: newWords(whole, subject),
    whole,
    number,
    answers: [...new Set(answers)].slice(0, 50),
    sent: new Date(Math.min(sent, Date.now())).toISOString(),
    ...(kind === "bounce" && { failed: await failedOf(mail, parse) }),
    ...filesOf(mail.attachments, how.refused),
    mark: createHash("sha256").update(JSON.stringify(signs)).digest("base64url"),
  };
}
