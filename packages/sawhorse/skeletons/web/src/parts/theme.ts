import type { Theme } from "sawhorse/react";

/** Your look. What you leave out comes from the plain one: `pnpm sawhorse docs parts`. */
export const theme: Theme = {
  light: {
    background: "#e9f1ec",
    subtle: "#d8e6dd",
    text: "#10291f",
    muted: "#4a6457",
    border: "#c9d9cf",
    accent: "#0b6e4f",
    link: "#0b6e4f",
  },
  dark: {
    background: "#0e1f18",
    subtle: "#1c3329",
    text: "#e6f2eb",
    muted: "#a3bcaf",
    border: "#2a4538",
    accent: "#7fd6b4",
    onAccent: "#04281c",
    link: "#7fd6b4",
  },
  weight: { strong: 700 },
  radius: { button: 99, field: 12, box: 18 },
  phone: { title: 34 },
  desktop: { title: 52 },
  css: ".s-title { font-weight: 800; letter-spacing: -0.045em; line-height: 1.02; text-wrap: balance }",
};
