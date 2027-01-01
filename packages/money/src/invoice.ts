/// <reference lib="esnext.temporal" />
import { listener, sql, type Action } from "sawhorse";
import { partOf, ratesOf, taxIn } from "./lines.ts";
import { invoice, payment, refund, type Payment, type Refund } from "./models.ts";
import type { Word } from "./paper.ts";
import { add, amountOf, minus, priceOf } from "./price.ts";

/** Who sells, and how the numbers look. */
export interface InvoiceOptions {
  /** Name, address and tax number, as they have to stand there. Lines apart with `\n`. */
  seller: string;
  /** In front of the number: `"SHOP-"` gives `SHOP-2027-0001`. */
  prefix?: string;
  /** Whose day it is: `"Europe/Paris"`. Left out: UTC. */
  timeZone?: string;
  /** How sums are written, `"fr"`, and the words on the page: `{ Invoice: "Facture" }`. Left out: English. */
  language?: string;
  words?: Partial<Record<Word, string>>;
}

/** No number is missing and none is there twice: it is counted in the save that writes the invoice, and the next one waits for that. */
async function numberOf({ prefix = "", timeZone = "UTC" }: InvoiceOptions) {
  const day = Temporal.Now.plainDateISO(timeZone).toString();
  const series = `${prefix}${day.slice(0, 4)}-`;
  const [next] = await sql<{ last: number }>(
    `insert into money_series values ($1, 1)
     on conflict (name) do update set last = money_series.last + 1 returning last`,
    [series],
  );
  return { day, number: series + String(next!.last).padStart(4, "0") };
}
const known = async (about: string) => (await invoice.list({ where: { about } }))[0];

/** The invoice of a payment: the one it has, or a new one. */
async function invoiceOf(paid: Payment, by: InvoiceOptions) {
  const { id, title, price, taxOnTop, buyer, note } = paid;
  const there = await known(id);
  if (there) return there;
  const all = paid.lines ?? [{ title, price, quantity: 1, tax: 0 }];
  const { currency } = amountOf(price);
  const taxes = ratesOf(all, taxOnTop).map((one) => ({
    rate: one.rate,
    price: priceOf({ amount: one.amount, currency }),
    tax: priceOf({ amount: taxIn(one), currency }),
  }));
  return invoice.create({
    ...(await numberOf(by)),
    payment: id,
    about: id,
    price,
    taxes,
    lines: all,
    taxOnTop,
    seller: by.seller,
    buyer,
    note,
  });
}

/** The credit note of what went back. Of several, the last one makes every rate of tax come out to the cent. */
async function creditOf({ id, payment: of, price }: Refund, by: InvoiceOptions) {
  if (await known(id)) return;
  const { number: corrects, ...first } = await invoiceOf(await payment.get(of), by);
  const numbered = await numberOf(by); // from here on, nobody else writes one
  const where = { payment: of, corrects: { not: null } };
  const earlier = await invoice.list({ where, limit: Infinity });
  const before = earlier.map((one) => minus(one.price));
  const rates = first.taxes.map((one) => ({ rate: one.rate, amount: amountOf(one.price).amount }));
  const { currency } = amountOf(price);
  const [is, was] = [add(price, ...before), add(`0 ${currency}`, ...before)].map((sum) =>
    partOf(rates, amountOf(sum).amount),
  );
  const taxes = rates.map(({ rate }, n) => ({
    rate,
    price: priceOf({ amount: was![n]!.amount - is![n]!.amount, currency }),
    tax: priceOf({ amount: taxIn(was![n]!) - taxIn(is![n]!), currency }),
  }));
  const { title } = first.lines[0]!;
  await invoice.create({
    ...numbered,
    payment: of,
    about: id,
    corrects,
    price: minus(price),
    taxes,
    seller: first.seller,
    buyer: first.buyer,
    note: first.note,
    lines: taxes.map(({ rate: tax, ...one }) => ({ title, price: one.price, quantity: 1, tax })),
  });
}

/** Writes each of them once, when it is time. */
export const invoicing = (by: InvoiceOptions): Action[] => [
  listener({
    name: "money-invoice-paid",
    on: [payment.created(), payment.changed("status")],
    retries: 8,
    execute: async ({ record }) => {
      if (record.billed || record.status === "paid") await invoiceOf(record, by);
    },
  }),
  listener({
    name: "money-invoice-refunded",
    on: refund.changed("status"),
    retries: 8,
    execute: async ({ record }) => {
      if (record.status === "done") await creditOf(record, by);
    },
  }),
];
