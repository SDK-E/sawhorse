import { SawhorseError } from "sawhorse";

/** A price in words: `"19 EUR"`, `"0.5 USD"`. No doubt between cents and euros. */
export type Price = `${number} ${string}`;
/** The same in the smallest piece of its currency, as payment companies count: 1900 and `"EUR"`. */
export interface Amount {
  amount: number;
  currency: string;
}

/** ISO 4217, those that don't have two decimals. The browser's own list differs from it (forint, dinar of Iraq). */
const OTHER: Readonly<Record<number, string>> = {
  0: "BIF CLP DJF GNF ISK JPY KMF KRW PYG RWF UGX UYI VND VUV XAF XOF XPF",
  3: "BHD IQD JOD KWD LYD OMR TND",
  4: "CLF UYW",
};
const decimals = (currency: string): number =>
  Number(Object.entries(OTHER).find(([, all]) => all.split(" ").includes(currency))?.[0] ?? 2);

/** Reads `"19.90 EUR"` as 1990 cents. What is smaller than a cent is refused, not rounded. */
export function amountOf(price: string): Amount {
  const [, minus = "", whole, after = "", currency] =
    /^(-?)(\d+)(?:\.(\d+))? ([A-Z]{3})$/.exec(price) ?? [];
  if (!whole || !currency) throw wrong(price, 'write it like "19 EUR".');
  const many = decimals(currency);
  if (after.length > many) throw wrong(price, `${currency} has ${many} decimals.`);
  const amount = Number(minus + whole + after.padEnd(many, "0"));
  if (!Number.isSafeInteger(amount)) throw wrong(price, "that is too much.");
  return { amount, currency };
}
/** Writes 1990 cents as `"19.90 EUR"`, and 1900 as `"19 EUR"`. */
export function priceOf({ amount, currency }: Amount): Price {
  const many = decimals(currency);
  const written = (Number(amount) / 10 ** many).toFixed(many).replace(/\.0+$/, "");
  return `${written} ${currency}` as Price;
}
const wrong = (price: string, why: string) =>
  new SawhorseError("invalid_input", `The price "${price}": ${why}`);

/** Something people can pay, always written the same way. */
export function above0(price: string): Price {
  const read = amountOf(price);
  if (read.amount > 0) return priceOf(read);
  throw wrong(price, "it has to be more than nothing.");
}
/** All of them together. Two currencies don't add up. */
export const add = (first: string, ...more: string[]): Price =>
  more.reduce<Price>((all, one) => {
    const [a, b] = [amountOf(all), amountOf(one)];
    if (a.currency !== b.currency) throw wrong(one, `the rest is in ${a.currency}.`);
    return priceOf({ ...a, amount: a.amount + b.amount });
  }, first as Price);
export const minus = (price: string): Price =>
  priceOf({ ...amountOf(price), amount: -amountOf(price).amount });
