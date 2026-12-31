import type { InvoiceOptions } from "./invoice.ts";
import { lineOf } from "./lines.ts";
import type { Invoice, Payment } from "./models.ts";
import { add, minus, priceOf } from "./price.ts";

const WORDS = [
  ...(["Invoice", "Credit note", "for", "From", "To", "Quantity", "Price", "Sum"] as const),
  ...(["Tax", "without tax", "Total", "Paid on", "Pay"] as const),
];
/** A word on the page. */
export type Word = (typeof WORDS)[number];

const SIGNS: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
/** Text from people, for a page. */
export const safe = (text: string) => text.replaceAll(/[&<>"]/g, (sign) => SIGNS[sign]!);
/** A page a browser may keep nowhere. */
export const html = (body: string, lang = "en") =>
  new Response(
    `<!doctype html><html lang="${lang}"><meta charset="utf-8"><meta name="viewport" content="width=device-width">${body}`,
    { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } },
  );
const STYLE = `<style>body{font:15px/1.5 system-ui;max-width:44rem;margin:3rem auto;padding:0 1rem}section{display:flex;gap:3rem;white-space:pre-line;margin:2rem 0}
table{width:100%;border-collapse:collapse}td,th{padding:.4rem 0;text-align:end;border-bottom:1px solid #ddd}td:first-child,th:first-child{text-align:start}@media print{a{display:none}}</style>`;

const row = (cells: string[], kind = "td") =>
  `<tr>${cells.map((cell) => `<${kind}>${cell}</${kind}>`).join("")}</tr>`;

/** An invoice to read, print or keep as a PDF. */
export function paper(one: Invoice, of: Payment, { language = "en", words }: InvoiceOptions) {
  const w = (word: Word) => safe(words?.[word] ?? word);
  const sum = (price: string) => {
    const [amount, currency] = price.split(" ");
    const style = { style: "currency", currency } as const;
    return new Intl.NumberFormat(language, style).format(Number(amount));
  };
  const day = (at: string) =>
    new Intl.DateTimeFormat(language, { dateStyle: "long", timeZone: "UTC" }).format(new Date(at));
  const name = `${w(one.corrects ? "Credit note" : "Invoice")} ${safe(one.number)}`;
  const about = one.corrects ? `${w("for")} ${safe(one.corrects)}, ` : "";
  const pay = `<a href="/api/money/pay/${of.id}">${w("Pay")}</a>`;
  const state = of.paidAt ? `${w("Paid on")} ${day(of.paidAt)}` : pay;
  const lines = one.lines.map((line) =>
    row([
      safe(line.title),
      `${line.quantity}`,
      sum(line.price),
      `${line.tax} %`,
      sum(priceOf(lineOf(line))),
    ]),
  );
  const taxes = one.taxes.map(({ rate, price, tax }) =>
    row([`${w("Tax")} ${rate} %`, `${sum(add(price, minus(tax)))} ${w("without tax")}`, sum(tax)]),
  );
  return html(
    `<title>${name}</title>${STYLE}<h1>${name}</h1><p>${about}${day(one.day)}</p>
<section><div><b>${w("From")}</b>\n${safe(one.seller)}</div>${one.buyer ? `<div><b>${w("To")}</b>\n${safe(one.buyer)}</div>` : ""}</section>
<table>${row([w("Invoice"), w("Quantity"), w("Price"), w("Tax"), w("Sum")], "th")}${lines.join("")}</table>
<table>${taxes.join("")}${row([`<b>${w("Total")}</b>`, "", `<b>${sum(one.price)}</b>`])}</table>
<p style="white-space:pre-line">${safe(one.note ?? "")}</p>${one.corrects ? "" : `<p>${state}</p>`}`,
    language,
  );
}
