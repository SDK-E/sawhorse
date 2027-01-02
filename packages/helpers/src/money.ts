import { round } from "./numbers.ts";

/** ISO 4217, those that don't have two decimals. What Intl says differs from it for some, such as the dinar of Iraq. */
const OTHER: Readonly<Record<number, string>> = {
  0: "BIF CLP DJF GNF ISK JPY KMF KRW PYG RWF UGX UYI VND VUV XAF XOF XPF",
  3: "BHD IQD JOD KWD LYD OMR TND",
  4: "CLF UYW",
};
function decimals(currency: string): number {
  if (!/^[A-Z]{3}$/.test(currency))
    throw new RangeError(`"${currency}" is no currency. Write its three letters: "EUR".`);
  return Number(Object.entries(OTHER).find(([, all]) => all.includes(currency))?.[0] ?? 2);
}

/** A price without its tax, the tax, and both together. */
export interface Taxed {
  net: number;
  tax: number;
  gross: number;
}

/**
 * Tax on top of a price, `rate` in percent. The three always add up to the cent.
 * @example addTax(99.99, 20) // { net: 99.99, tax: 20, gross: 119.99 }
 */
export function addTax(net: number, rate: number, currency = "EUR"): Taxed {
  const places = decimals(currency);
  const tax = round((net * rate) / 100, places);
  return { net, tax, gross: round(net + tax, places) };
}

/**
 * The tax that is in a price already.
 * @example removeTax(120, 20) // { net: 100, tax: 20, gross: 120 }
 */
export function removeTax(gross: number, rate: number, currency = "EUR"): Taxed {
  const places = decimals(currency);
  const net = round(gross / (1 + rate / 100), places);
  return { net, tax: round(gross - net, places), gross };
}

/**
 * An amount in another currency, rounded as that one is. `rates`: how much of each one gets for the same one, as banks
 * publish them for a euro. The same one counts as 1.
 * @example convertMoney(100, "EUR", "USD", { EUR: 1, USD: 1.085 }) // 108.5
 * @example convertMoney(100, "USD", "JPY", { USD: 1.085, JPY: 169.4 }) // 15613
 */
export function convertMoney(
  amount: number,
  from: string,
  to: string,
  rates: Readonly<Record<string, number>>,
): number {
  const rateOf = (currency: string): number => {
    const rate = rates[currency];
    if (rate !== undefined && rate > 0) return rate;
    throw new RangeError(
      `There is no rate for ${currency}. Add it to the rates: { ${currency}: 1 }`,
    );
  };
  if (from === to) return round(amount, decimals(to));
  return round((amount / rateOf(from)) * rateOf(to), decimals(to));
}

/**
 * An amount in the smallest piece of its currency, as payment companies count. Yen have none smaller.
 * @example toCents(19.99) // 1999
 * @example toCents(500, "JPY") // 500
 */
export const toCents = (amount: number, currency = "EUR"): number =>
  round(amount * 10 ** decimals(currency));

/**
 * The other way round.
 * @example fromCents(1999) // 19.99
 */
export const fromCents = (cents: number, currency = "EUR"): number =>
  cents / 10 ** decimals(currency);
