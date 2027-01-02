import type { ReactNode } from "react";

/** The colors, by what they are for. A part names one of these and never a color. */
export interface Colors {
  background: string;
  /** Behind a thing that stands a little apart. */
  subtle: string;
  text: string;
  muted: string;
  /** Between two things. */
  border: string;
  /** Around what can be filled in. */
  outline: string;
  /** Over the page while something is open. */
  overlay: string;
  /** The main button, and what is chosen. */
  accent: string;
  onAccent: string;
  link: string;
  /** What is wrong, and what can't be taken back. */
  danger: string;
  /** Behind what an AI says. */
  ai: string;
  onAi: string;
}

/** Sizes of letters, and of room: `margin` at the sides, `gapMd` and `gapLg` between things. */
export interface Sizes {
  small: number;
  text: number;
  medium: number;
  large: number;
  title: number;
  display: number;
  margin: number;
  gapMd: number;
  gapLg: number;
}

/**
 * Your own look.
 *
 * All of it can be left out: what is missing comes from the plain look.
 */
export interface Theme {
  light?: Partial<Colors>;
  dark?: Partial<Colors>;
  /** A family of typefaces. Without it, the one of the device. */
  font?: string;
  weight?: { text?: number; strong?: number };
  /** Corners, in pixels. */
  radius?: { button?: number; field?: number; box?: number };
  phone?: Partial<Sizes>;
  /** From 620 pixels on. */
  desktop?: Partial<Sizes>;
  /** Draws the largest headings in a way of its own. */
  display?: (props: { children: string }) => ReactNode;
  /** More CSS, for what these values don't reach. */
  css?: string;
}

/** The plain look. */
export const defaultTheme = {
  light: {
    background: "#ffffff",
    subtle: "#f3f4f6",
    text: "#16181d",
    muted: "#5b626d",
    border: "#e3e5e9",
    outline: "#858c98",
    overlay: "#0b0d1247",
    accent: "#2457d6",
    onAccent: "#ffffff",
    link: "#2457d6",
    danger: "#b3261e",
    ai: "#edf1fd",
    onAi: "#17213f",
  },
  dark: {
    background: "#121418",
    subtle: "#1f2228",
    text: "#f1f2f5",
    muted: "#a4abb7",
    border: "#2c3037",
    outline: "#757d8a",
    overlay: "#00000094",
    accent: "#8fb0ff",
    onAccent: "#0c1a3d",
    link: "#8fb0ff",
    danger: "#ffb0a6",
    ai: "#1c2440",
    onAi: "#e8edff",
  },
  weight: { text: 400, strong: 600 },
  radius: { button: 10, field: 8, box: 12 },
  phone: {
    small: 15,
    text: 16.5,
    medium: 17.5,
    large: 18.5,
    title: 23,
    display: 32,
    margin: 22,
    gapMd: 22,
    gapLg: 44,
  },
  desktop: {
    small: 15.5,
    text: 17,
    medium: 18.5,
    large: 21,
    title: 28,
    display: 40,
    margin: 72,
    gapMd: 28,
    gapLg: 64,
  },
} satisfies Theme;

const DEVICE = "system-ui, sans-serif";
/** A color and a size are both called `text`. */
const colorsOf = ({ text, ...others }: Partial<Colors>): object => ({ ...others, textColor: text });

/** `onAccent` becomes `--s-on-accent`. The names never meet those of the page around. */
const valuesOf = (values: object, unit = ""): string =>
  Object.entries(values)
    .map(([name, value]) => {
      const written = name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
      return `--s-${written}:${value}${unit};`;
    })
    .join("");

/** Says which of both it is. A build writes `light-dark()` with these two, for browsers that don't know it yet. */
const lit = (now: "light" | "dark", other: "light" | "dark") =>
  `color-scheme:${now};--lightningcss-${now}:initial;--lightningcss-${other}: ;`;

/** The theme as CSS for one place of the page. `dark` left out: as the device is set. */
export function cssOf(theme: Theme, place: string, dark: boolean | undefined): string {
  const light = valuesOf(colorsOf({ ...defaultTheme.light, ...theme.light }));
  const night = `${lit("dark", "light")}${valuesOf(colorsOf({ ...defaultTheme.dark, ...theme.dark }))}`;
  const weight = { ...defaultTheme.weight, ...theme.weight };
  return [
    `${place}{${dark ? night : `${lit("light", "dark")}${light}`}`,
    `--s-font:${theme.font ? `${theme.font}, ` : ""}${DEVICE};`,
    `--s-regular:${weight.text};--s-strong:${weight.strong};`,
    valuesOf(prefixed({ ...defaultTheme.radius, ...theme.radius }), "px"),
    `${valuesOf({ ...defaultTheme.phone, ...theme.phone }, "px")}}`,
    `@media(min-width:620px){${place}{`,
    `${valuesOf({ ...defaultTheme.desktop, ...theme.desktop }, "px")}}}`,
    // The bars of the window too, where the look fills the page.
    `:root:has(#root>${place}){color-scheme:${dark === undefined ? "light dark" : dark ? "dark" : "light"}}`,
    dark === undefined ? `@media(prefers-color-scheme:dark){${place}{${night}}}` : "",
    theme.css ?? "",
  ].join("");
}
/** The room between things under each other. */
export type Gap = "xs" | "sm" | "md" | "lg";
export const roomOf = (gap: Gap) => ({
  rowGap: { xs: "8px", sm: "16px", md: "var(--s-gap-md)", lg: "var(--s-gap-lg)" }[gap],
});
const prefixed = (radius: object) =>
  Object.fromEntries(Object.entries(radius).map(([name, value]) => [`${name}Radius`, value]));
