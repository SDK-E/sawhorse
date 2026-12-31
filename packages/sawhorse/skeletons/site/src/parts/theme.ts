import type { Theme } from "sawhorse/react";

/** Your look. What you leave out comes from the plain one: `pnpm sawhorse docs parts`. */
export const theme: Theme = {
  light: {
    background: "#f6f2ff",
    text: "#1c1a3a",
    muted: "#5d5a7a",
    border: "#ddd4f0",
    accent: "#d6336c",
    link: "#b3204f",
  },
  dark: {
    background: "#17152e",
    text: "#f4efff",
    muted: "#b3aed0",
    border: "#322e57",
    accent: "#ff9dbf",
    onAccent: "#3f0a20",
    link: "#ff9dbf",
  },
  radius: { button: 99, field: 10, box: 14 },
  phone: { display: 44, title: 36, large: 20, text: 17.5 },
  desktop: { display: 76, title: 54, large: 23, text: 18.5 },
  css: `
.s-display, .s-title { font-weight: 800; letter-spacing: -0.05em; line-height: 0.98; text-wrap: balance }
.s-words { max-width: 38em }
`,
};
