import { asProject, sql } from "sawhorse";
import { priceOfLines, type Line } from "./lines.ts";
import { payment } from "./models.ts";
import { above0, type Price } from "./price.ts";

/** What somebody pays for. */
export interface CheckoutOptions {
  /** What they read on the page where they pay. */
  title: string;
  /** All of it, the tax in it. Left out: what the `lines` come to. */
  price?: Price;
  /** Per cent of tax in the price. */
  tax?: number;
  /** For an invoice with more than one line, a discount or several rates of tax. */
  lines?: readonly Line[];
  /** The prices of the lines are without tax: it comes on top. */
  taxOnTop?: boolean;
  /** Name, address and tax number for the invoice, lines apart with `\n`. */
  buyer?: string | undefined;
  /** Words on the invoice, such as why there is no tax. */
  note?: string | undefined;
  /** `"now"`: the invoice comes at once, and is paid later. Left out: when it is paid. */
  invoice?: "now";
  /** Only in these ways. Left out: in all that the company has. */
  ways?: ("bank" | "card")[] | undefined;
  /** Yours: the number of the order. A listener finds it in the payment. */
  reference?: string | undefined;
  /** Where they go afterwards, paid or not: `/orders/7`. Left out: the first page. */
  back?: string;
}

/** Whoever this is for. Nobody, when the project itself is at work. */
export async function asker(): Promise<string | null> {
  const [found] = await sql<{ who: string | null }>(
    "select nullif(current_setting('app.who'), '') as who",
  );
  return found!.who;
}

/**
 * Asks whoever this is for to pay once. Send them to `url`: it leads to the payment company, and can go in a mail as well.
 *
 * Works inside `execute`, and is saved with everything else there, or not at all.
 */
export const checkout = async (options: CheckoutOptions) =>
  askFor(options, { owner: (await asker()) ?? undefined });

type Added = { owner?: string | undefined; subscription?: string };
export async function askFor(options: CheckoutOptions, { owner, ...added }: Added) {
  const { title, back = "/", tax = 0, invoice, ...more } = options;
  const all = (more.lines ?? [{ title, price: more.price ?? "", tax }]).map((one) => ({
    quantity: 1,
    tax: 0,
    ...one,
  }));
  const price = above0(priceOfLines(all, more.taxOnTop));
  const what = { ...more, ...added, title, price, back, lines: all, billed: invoice === "now" };
  const made = await asProject(() => payment.create({ ...what, ...(owner && { owner }) }));
  return { ...made, url: `/api/money/pay/${made.id}` };
}
