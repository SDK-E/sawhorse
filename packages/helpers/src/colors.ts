import {
  converter,
  formatHex,
  interpolate,
  modeHsl,
  modeLrgb,
  modeOklab,
  modeOklch,
  modeRgb,
  parse,
  toGamut,
  useMode,
  wcagContrast,
  type Oklch,
} from "culori/fn";

for (const mode of [modeRgb, modeLrgb, modeHsl, modeOklab]) useMode(mode as typeof modeRgb);
useMode(modeOklch);
const oklch = converter("oklch");
const shown = toGamut("rgb", "oklch");

function read(color: string): Oklch {
  const found = oklch(parse(color));
  if (!found)
    throw new TypeError(
      `"${color}" is no color. Write it as in CSS: "#2357d8", "rgb(35 87 216)", "teal".`,
    );
  return found;
}
const write = (color: Oklch): string => formatHex(shown(color))!;
const between = (value: number): number => Math.min(Math.max(value, 0), 1);

/**
 * How well one color stands out from another, from 1 to 21, as the rules for readable pages count it.
 * @example contrastRatio("black", "white") // 21
 */
export const contrastRatio = (one: string, other: string): number =>
  Math.round(wcagContrast(read(one), read(other)) * 100) / 100;

/**
 * Whether people can read a text in this color on that one. Large letters need less.
 * @example isReadable("#777", "white") // false
 * @example isReadable("#777", "white", "large") // true
 */
export const isReadable = (
  text: string,
  background: string,
  size: "normal" | "large" = "normal",
): boolean => wcagContrast(read(text), read(background)) >= (size === "large" ? 3 : 4.5);

/**
 * The one of two colors that is read better on this one, such as on the color a customer chose.
 * @example readableTextColor("#ffd400") // "#000000"
 * @example readableTextColor("navy") // "#ffffff"
 */
export function readableTextColor(background: string, dark = "#000000", light = "#ffffff"): string {
  const on = read(background);
  return wcagContrast(read(dark), on) >= wcagContrast(read(light), on) ? dark : light;
}

/**
 * A color between two, as the eye sees it. 0 is the first one, 1 the second.
 * @example mixColors("#ff0000", "#0000ff", 0.5) // "#8c53a2"
 */
export const mixColors = (one: string, other: string, share = 0.5): string =>
  formatHex(interpolate([read(one), read(other)], "oklab")(between(share)))!;

/**
 * The same color, lighter: 0.1 is a step one sees.
 * @example lighten("#2357d8", 0.1) // "#3f77fb"
 */
export function lighten(color: string, by = 0.1): string {
  const its = read(color);
  return write({ ...its, l: between(its.l + by) });
}
/**
 * The same color, darker.
 * @example darken("#2357d8", 0.1) // "#0735b6"
 */
export const darken = (color: string, by = 0.1): string => lighten(color, -by);

/** From nearly white to nearly black. */
const STEPS = {
  50: 0.97,
  100: 0.94,
  200: 0.88,
  300: 0.8,
  400: 0.71,
  500: 0.62,
  600: 0.54,
  700: 0.46,
  800: 0.38,
  900: 0.3,
  950: 0.22,
};
/**
 * All shades of one color, from 50, nearly white, to 950, nearly black: for a look made from one color.
 * @example colorScale("#2357d8")[700] // "#1c4bbf"
 */
export function colorScale(color: string): Record<keyof typeof STEPS, string> {
  const its = read(color);
  const shades = Object.entries(STEPS).map(([step, l]) => {
    // Very light and very dark ones with full color would glare.
    const calm = 1 - Math.abs(l - 0.6) ** 2 * 4;
    return [step, write({ ...its, l, c: its.c * Math.min(Math.max(calm, 0.15), 1) })];
  });
  return Object.fromEntries(shades) as Record<keyof typeof STEPS, string>;
}

/**
 * A color that always belongs to the same name, such as behind somebody's initials. White letters can be read on each.
 * @example colorFor("Ada") === colorFor("Ada") // true
 */
export function colorFor(name: string): string {
  let sum = 0;
  for (const letter of name) sum = (sum * 31 + letter.codePointAt(0)!) % 360_360;
  return write({ mode: "oklch", l: 0.5, c: 0.13, h: (sum * 137.508) % 360 });
}
