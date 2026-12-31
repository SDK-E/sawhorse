import type { Theme } from "sawhorse/react";

/** Your look. What you leave out comes from the plain one: `pnpm sawhorse docs parts`. */
export const theme: Theme = {
  light: { accent: "#4a2fbd", link: "#4a2fbd", ai: "#efecfb", onAi: "#221752", subtle: "#fff3c4" },
  dark: { accent: "#c6b0ff", onAccent: "#22104f", link: "#c6b0ff", ai: "#2a2150", subtle: "#4a3f12" },
  radius: { button: 12, field: 16, box: 16 },
  phone: { title: 30 },
  desktop: { title: 40 },
  css: `
.s-title { font-weight: 750; letter-spacing: -0.04em }
aside { align-self: start; position: sticky; top: 24px; padding: 22px 24px 28px; background: var(--s-subtle); border-radius: 3px 3px 22px 3px }
aside label:has(:checked) { text-decoration: line-through; opacity: 0.6 }
`,
};
