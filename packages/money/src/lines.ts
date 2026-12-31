import type { Lines } from "./models.ts";
import { add, amountOf, priceOf, type Price } from "./price.ts";

/** One line of what is sold. */
export interface Line {
  title: string;
  /** For one of it. Less than nothing is a discount. */
  price: Price;
  /** Left out: 1. */
  quantity?: number;
  /** Per cent of tax: 20, 5.5. Left out: none. */
  tax?: number;
}

/** What there is at one rate of tax, in cents, the tax in it. */
export type Rate = { rate: number; amount: number };
/** Per cent in thousandths, so that 5.5 and 8.1 are whole. */
const HUNDRED = 100_000;
const thousandths = (rate: number) => Math.round(rate * 1000);
export const taxIn = ({ rate, amount }: Rate) =>
  Math.round((amount * thousandths(rate)) / (HUNDRED + thousandths(rate)));

/** The price of a line, for all of it. */
export const lineOf = ({ price, quantity }: Lines[number]) => {
  const { amount, currency } = amountOf(price);
  return { amount: Math.round(Number((amount * quantity).toFixed(4))), currency };
};

/** What the lines come to at each rate. Tax is rounded once for each rate, not on every line. */
export function ratesOf(all: Lines, taxOnTop?: boolean): Rate[] {
  const sums = new Map<number, number>();
  for (const line of all) sums.set(line.tax, (sums.get(line.tax) ?? 0) + lineOf(line).amount);
  return [...sums].map(([rate, sum]) => ({
    rate,
    amount: taxOnTop ? sum + Math.round((sum * thousandths(rate)) / HUNDRED) : sum,
  }));
}
export const total = (rates: readonly Rate[]) => rates.reduce((all, { amount }) => all + amount, 0);

/** Which part of each rate `amount` is. The parts always add up to it. */
export function partOf(rates: readonly Rate[], amount: number): Rate[] {
  let [before, given] = [0, 0];
  return rates.map(({ rate, amount: whole }) => {
    before += whole;
    const upTo = Math.round((amount * before) / total(rates));
    const part = upTo - given;
    given = upTo;
    return { rate, amount: part };
  });
}

/** The price of all of it. All lines have to be in one currency. */
export function priceOfLines(all: Lines, taxOnTop?: boolean): Price {
  const { currency } = amountOf(all[0]!.price);
  for (const { price } of all) add(`0 ${currency}`, price);
  return priceOf({ amount: total(ratesOf(all, taxOnTop)), currency });
}
