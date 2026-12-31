import type { Theme } from "@sdk-e/sawhorse-screens";
import type { WideLetters } from "../../../examples/fitted-heading.fit.ts";
import { fittedHeading } from "../../../examples/fitted-heading.tsx";
import widths from "./widths.json" with { type: "json" };

const table = widths as unknown as WideLetters["table"];

/** A look far from the plain one, to see that a theme reaches everything. */
export const theme: Theme = {
  light: {
    ...{ background: "#ffffff", subtle: "#f3f3f2", text: "#000000", muted: "#666666" },
    ...{ border: "#e6e6e6", outline: "#8a8a8a", overlay: "#0000002e", accent: "#000000" },
    ...{ onAccent: "#ffffff", link: "#000000", danger: "#000000", ai: "#000000", onAi: "#ffffff" },
  },
  dark: {
    ...{ background: "#000000", subtle: "#171717", text: "#ffffff", muted: "#a3a3a3" },
    ...{ border: "#2b2b2b", outline: "#7d7d7d", overlay: "#ffffff26", accent: "#ffffff" },
    ...{ onAccent: "#000000", link: "#ffffff", danger: "#ffffff", ai: "#262626", onAi: "#ffffff" },
  },
  font: "Text",
  weight: { text: 430, strong: 570 },
  radius: { button: 99, field: 10, box: 14 },
  display: fittedHeading({ wide: { family: "Wide", at: [78, 100, 132], table } }),
  css: `.s-page{max-width:1336px}
.s-list [role=row]{border:0}
.s-list .s-between{align-items:center}
.s-list .s-end{color:var(--s-muted);font-size:var(--s-small)}
.s-option{border:0;border-bottom:1px solid var(--s-border)}
.s-field:has(>.s-box){max-width:544px}
.s-chat-input textarea{font-size:var(--s-medium)}
.s-chat-input [data-empty] .s-primary{visibility:hidden}
@media(min-width:620px){
.s-shell>nav{gap:0 18px;font-size:var(--s-small)}
.s-shell>nav>b{margin:0}
}
.s-page .stat b{letter-spacing:-.07em}
.s-ghost{text-decoration-color:var(--s-outline)}
.s-working{display:inline-grid;justify-items:start}
.s-working>*{grid-area:1/1}
.s-working::after{content:attr(data-text);grid-area:1/1;visibility:hidden;height:0;font-variation-settings:'wdth' 118}
.s-working>span{font-family:Wide;animation:breathe 1.8s cubic-bezier(.65,0,.35,1) infinite alternate}
@keyframes breathe{from{font-variation-settings:'wdth' 88}to{font-variation-settings:'wdth' 118}}`,
};
