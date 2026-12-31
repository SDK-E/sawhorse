import type { Theme } from "sawhorse/react";

/** Your look. What you leave out comes from the plain one: `pnpm sawhorse docs parts`. */
export const theme: Theme = {
  light: { accent: "#a63d1e", link: "#a63d1e", border: "#d9d3d0", text: "#241712" },
  dark: { accent: "#ffb59c", onAccent: "#3d1204", link: "#ffb59c" },
  radius: { button: 4, field: 4, box: 4 },
  phone: { title: 30 },
  desktop: { title: 42 },
  css: ".s-title { font-weight: 700; letter-spacing: -0.04em }",
};
