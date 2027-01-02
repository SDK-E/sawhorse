import { formatNumber, type For } from "./format.ts";

/** How much of the first one of its row each is. The names are those that Intl writes in every language. */
const SIZES = {
  length: {
    meter: 1,
    millimeter: 0.001,
    centimeter: 0.01,
    kilometer: 1000,
    inch: 0.0254,
    foot: 0.3048,
    yard: 0.9144,
    mile: 1609.344,
  },
  weight: { gram: 1, kilogram: 1000, ounce: 28.349523125, pound: 453.59237, stone: 6350.29318 },
  volume: { liter: 1, milliliter: 0.001, "fluid-ounce": 0.0295735295625, gallon: 3.785411784 },
  area: { hectare: 1, acre: 0.40468564224 },
  speed: { "meter-per-second": 1, "kilometer-per-hour": 1 / 3.6, "mile-per-hour": 0.44704 },
  time: { second: 1, minute: 60, hour: 3600, day: 86_400, week: 604_800 },
  heat: { celsius: 1, fahrenheit: 5 / 9 },
} as const;
type Sizes = typeof SIZES;
/** `"kilometer"`, `"pound"`, `"celsius"`. */
export type Unit = { [Kind in keyof Sizes]: keyof Sizes[Kind] }[keyof Sizes] & string;
/** Those that one can turn into each other. */
type Like<U extends Unit> = {
  [Kind in keyof Sizes]: U extends keyof Sizes[Kind] ? keyof Sizes[Kind] : never;
}[keyof Sizes] &
  string;

const ZERO: Readonly<Record<string, number>> = { fahrenheit: 32 };

/**
 * From one unit to another: lengths, weights, volumes, areas, speeds, times and temperatures. Gallons and fluid ounces
 * are those of the United States.
 * @example convertUnit(26.2, "mile", "kilometer") // 42.1648128
 * @example convertUnit(68, "fahrenheit", "celsius") // 20
 */
export function convertUnit<U extends Unit>(number: number, from: U, to: Like<U>): number {
  const row: Readonly<Record<string, number>> | undefined = Object.values(SIZES).find(
    (one) => from in one && to in one,
  );
  if (!row) throw new RangeError(`There is no way from ${from} to ${to}.`);
  const plain = (number - (ZERO[from] ?? 0)) * row[from]!;
  // The dust of multiplying is no part of the answer.
  return Number((plain / row[to]! + (ZERO[to] ?? 0)).toPrecision(14));
}

/**
 * A number with its unit, as people read it.
 * @example formatUnit(42.195, "kilometer") // "42.2 km"
 * @example formatUnit(3, "hour", { unitDisplay: "long" }, { language: "fr" }) // "3 heures"
 */
export const formatUnit = (
  number: number,
  unit: Unit,
  how: Intl.NumberFormatOptions = {},
  reader?: For,
): string =>
  formatNumber(number, { style: "unit", unit, maximumFractionDigits: 1, ...how }, reader);
