import { languageOf, once } from "./here.ts";

/**
 * Rounds to this many places after the point, half away from zero, as on an invoice.
 * @example round(1.005, 2) // 1.01
 * @example round(-2.5) // -3
 */
export function round(number: number, places = 0): number {
  const scale = 10 ** places;
  const whole = Math.round(Number((Math.abs(number) * scale).toPrecision(15)));
  return (Math.sign(number) * whole) / scale;
}

/**
 * Not less than one and not more than the other.
 * @example clamp(120, 0, 100) // 100
 */
export const clamp = (number: number, least: number, most: number): number =>
  Math.min(Math.max(number, least), most);

/**
 * Splits an amount so that nothing is lost: evenly, or by weights.
 * @example splitAmount(100, 3) // [33.34, 33.33, 33.33]
 * @example splitAmount(100, [2, 1]) // [66.67, 33.33]
 */
export function splitAmount(amount: number, by: number | readonly number[], places = 2): number[] {
  const weights = typeof by === "number" ? Array<number>(by).fill(1) : by;
  const all = weights.reduce((sum, one) => sum + one, 0);
  if (!(all > 0))
    throw new RangeError("splitAmount needs at least one part that weighs something.");
  const scale = 10 ** places;
  const whole = Math.round(amount * scale);
  const exact = weights.map((one) => (whole * one) / all);
  const parts = exact.map(Math.trunc);
  const left = whole - parts.reduce((sum, one) => sum + one, 0);
  const turn = exact
    .map((one, at) => ({ at, rest: Math.abs(one - Math.trunc(one)) }))
    .toSorted((one, other) => other.rest - one.rest);
  for (let i = 0; i < Math.abs(left); i++) parts[turn[i]!.at]! += Math.sign(left);
  return parts.map((one) => one / scale);
}

/**
 * Reads a number as somebody typed it, with the signs of their language. Nothing when it is none.
 * @example parseNumber("1,234.5 €") // 1234.5
 * @example parseNumber("1.234,5", "de") // 1234.5
 */
export function parseNumber(text: string, language = languageOf()): number | undefined {
  const parts = once(Intl.NumberFormat, language, {}).formatToParts(-12345.6);
  const point = parts.find(({ type }) => type === "decimal")?.value ?? ".";
  const plain = text
    .replace(/[٠-٩۰-۹]/g, (one) => String(one.charCodeAt(0) & 15))
    .replace(/[−–]/g, "-")
    .split(point)
    .map((one) => one.replace(/[^\d-]/g, ""))
    .join(".");
  return /^-?(?:\d+\.?\d*|\.\d+)$/.test(plain) ? Number(plain) : undefined;
}
