import { expect, test } from "vitest";
import { newWords } from "../src/new-words.ts";
import { readMail } from "../src/read.ts";
import { letter, parts } from "./house.ts";

const read = (raw: string, to?: string) =>
  readMail(new TextEncoder().encode(raw), {
    home: "tools.example",
    server: "mail.example",
    refused: ["exe"],
    to,
  });

const report = (status: string) =>
  parts(
    "multipart/report; report-type=delivery-status",
    { From: "Mail <MAILER-DAEMON@mail.example>", "Return-Path": "<>" },
    ["Content-Type: text/plain", "Sorry."],
    [
      "Content-Type: message/delivery-status",
      `Reporting-MTA: dns; mail.example\r\n\r\nFinal-Recipient: rfc822; Ana@friends.example\r\nStatus: ${status}\r\nDiagnostic-Code: smtp; 550 No such person`,
    ],
    [
      "Content-Type: message/rfc822",
      letter({ "Message-ID": "<7@tools.example>", "Reply-To": "saw+k3y@in.tools.example" }),
    ],
  );

test.each([
  ["person", {}],
  ["person", { "Auto-Submitted": "no", "X-Auto-Response-Suppress": "All" }],
  // A form on a website, for somebody.
  ["person", { From: "no-reply@shop.example", "Reply-To": "ana@friends.example" }],
  // Colleagues with one address: the list is the one it was written to.
  ["person", { "List-ID": "Help <help.tools.example>", Precedence: "list" }],
  ["automatic", { "Auto-Submitted": "auto-replied; owner=x" }],
  ["automatic", { Precedence: "bulk" }],
  ["automatic", { "X-Autoreply": "yes" }],
  ["automatic", { "Return-Path": "<>" }],
  ["automatic", { From: "noreply@bank.example" }],
  ["automatic", { "Content-Type": "text/calendar; method=REPLY" }],
  ["list", { "List-ID": "News <news.shop.example>" }],
  ["list", { "List-Unsubscribe": "<https://shop.example/stop>" }],
  ["spam", { "X-Spam-Status": "Yes, score=9" }],
  ["own", { "Message-ID": "<abc@tools.example>" }],
])("%s: %o", async (kind, heads) => {
  expect((await read(letter(heads as unknown as Record<string, string>))).kind).toBe(kind);
});

test("a mail that didn't arrive says which it was", async () => {
  const { kind, failed } = await read(report("5.1.1"));
  expect(kind).toBe("bounce");
  expect(failed).toEqual({
    to: "ana@friends.example",
    forGood: true,
    why: "550 No such person",
    number: "<7@tools.example>",
    replyTo: "saw+k3y@in.tools.example",
  });
  expect((await read(report("4.4.1"))).failed?.forGood).toBe(false);
});

test("only our own mail server is believed", async () => {
  const says = (by: string, what: string) =>
    read(letter({ "Authentication-Results": `${by}; dkim=pass; dmarc=${what} header.from=x` }));
  expect((await says("mail.example", "pass")).proved).toBe(true);
  expect((await says("mail.example", "fail")).proved).toBe(false);
  expect((await says("evil.example", "pass")).proved).toBe(false);
  const two = letter({ "Authentication-Results": "mail.example; dmarc=fail" }).replace(
    "Subject:",
    "Authentication-Results: mail.example; dmarc=pass\r\nSubject:",
  );
  // Below ours stands what the sender wrote.
  expect((await read(`Authentication-Results: mail.example; dmarc=fail\r\n${two}`)).proved).toBe(
    false,
  );
});

test("the name is that of whoever gets the answer", async () => {
  const form = { From: "Site <no-reply@shop.example>", "Reply-To": "Ana <ana@friends.example>" };
  expect(await read(letter(form))).toMatchObject({ name: "Ana", replyTo: "ana@friends.example" });
  const bare = { ...form, "Reply-To": "ana@friends.example" };
  expect((await read(letter(bare))).name).toBe("");
  expect((await read(letter({}))).name).toBe("Ana Silva");
});

test("the address it came in by stands first", async () => {
  expect((await read(letter({ "Delivered-To": "saw@in.tools.example" }))).to).toEqual([
    "saw@in.tools.example",
    "help@tools.example",
  ]);
  const received = "from x by mail.example with SMTP id 1 for <other@in.tools.example>; Wed";
  expect((await read(letter({ Received: received }))).to[0]).toBe("other@in.tools.example");
  expect((await read(letter({}), "Other@In.tools.example")).to[0]).toBe("other@in.tools.example");
});

const file = (type: string, name: string, more = "", size = 20) =>
  [
    `Content-Type: ${type}; name="${name}"\r\nContent-Disposition: ${more ? "inline" : "attachment"}; filename="${name}"\r\nContent-Transfer-Encoding: base64${more}`,
    Buffer.alloc(size, 7).toString("base64"),
  ] as [string, string];

test("files are kept, but no programs, seals and pictures of a signature", async () => {
  const mail = await read(
    parts(
      "multipart/mixed",
      {},
      ["Content-Type: text/plain; charset=utf-8", "Look."],
      file("application/pdf", "../bill.pdf"),
      file("application/octet-stream", "win.EXE"),
      file("application/pkcs7-signature", "smime.p7s"),
      file("image/png", "logo.png", "\r\nContent-ID: <a>"),
      file("image/png", "screen.png", "\r\nContent-ID: <b>", 20_000),
    ),
  );
  expect(mail.files.map(({ name, inline }) => [name, inline])).toEqual([
    ["bill.pdf", false],
    ["screen.png", true],
  ]);
  expect(mail.left).toEqual(["win.EXE"]);
});

const said = "Yes, Friday is fine.\n\nAna";
test.each([
  [
    "Gmail",
    `${said}\n\nOn Wed, 30 Dec 2026 at 09:00, Tools <help@tools.example> wrote:\n\n> Friday?\n> \n> On Tue Ana wrote:\n>> Hi`,
  ],
  [
    "over two lines",
    `${said}\n\nLe mer. 30 déc. 2026 à 09:00, Tools\n<help@tools.example> a écrit :\n> Friday?\n`,
  ],
  [
    "Arabic",
    `${said}\n\nفي الأربعاء، ٣٠ ديسمبر ٢٠٢٦ في ٩:٠٠ ص تمت كتابة ما يلي بواسطة Tools <help@tools.example>:\u200f\n\n> Friday?`,
  ],
  [
    "Outlook",
    `${said}\n\n________________________________\nVon: Tools <help@tools.example>\nGesendet: Mittwoch, 30. Dezember 2026\nAn: Ana\nBetreff: The saw\n\nFriday?`,
  ],
  [
    "Outlook without a line",
    `${said}\n\nDe : Tools <help@tools.example>\nEnvoyé : mercredi\nÀ : Ana\nObjet : The saw\n\nFriday?`,
  ],
  [
    "old Outlook",
    `${said}\n\n-----Original Message-----\nFrom: Tools\nSent: Wednesday\nTo: Ana\nSubject: x\n\nFriday?`,
  ],
  ["with a signature", `${said}\n\n-- \nAna Silva\nFriends Ltd`],
])("%s: only what is new", (_, whole) => {
  expect(newWords(whole, "RE: The saw")).toBe(said);
});

test.each([
  ["answers in between", "> Friday?\nYes.\n> With the blade?\nNo."],
  [
    "a form somebody filled in",
    "Name: Ana\nMail: ana@friends.example\nOrder: 12\nText: Where is it?",
  ],
  ["nothing but a quote", "> Friday?"],
  ["a list", "We need:\n- a saw\n- 2 blades"],
])("%s: all of it", (_, whole) => {
  expect(newWords(whole, "The saw")).toBe(whole);
});

test("a mail in HTML alone reads like one in words", async () => {
  const html = `<style>p{}</style><p>Yes, <b>Friday</b>.</p><div class="gmail_quote"><div>On 30 Dec 2026 Tools &lt;<a href="mailto:help@tools.example">help@tools.example</a>&gt; wrote:<br></div><blockquote>Friday?</blockquote></div>`;
  const { text, whole } = await read(letter({ "Content-Type": "text/html" }, html));
  expect(text).toBe("Yes, Friday.");
  expect(whole).toContain("Friday?");
});

test("a page deep in itself is read as plain words, and quickly", async () => {
  const html = `${"<div>".repeat(100_000)}Yes, Friday.`;
  const from = performance.now();
  const { whole } = await read(letter({ "Content-Type": "text/html" }, html));
  expect(whole.trim()).toBe("Yes, Friday.");
  expect(performance.now() - from).toBeLessThan(1_000);
});
