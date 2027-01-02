/** Eight colors in an order that people who see few colors can tell apart, for light and for dark pages. */
const COLORS = [
  ["#257de0", "#338ced"],
  ["#f47230", "#e76624"],
  ["#00b894", "#00a888"],
  ["#f2a600", "#d28e05"],
  ["#ee7fac", "#e24d8b"],
  ["#008a17", "#0aac23"],
  ["#6a4ce2", "#9887ef"],
  ["#ec4647", "#eb6263"],
  ["#8b8f97", "#7f848d"],
];

export const STYLE = `
.c-chart {
  ${COLORS.map(([light, dark], at) => `--c-${at}: light-dark(${light}, ${dark});`).join("\n  ")}
  container-type: inline-size;
  margin: 0;
  display: grid;
  gap: 12px;
}
.c-chart[data-loading="true"] .c-plot {
  opacity: 0.6;
}
.c-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px 16px;
}
.c-head strong {
  font-weight: var(--s-strong);
}
.c-head button {
  border: 0;
  padding: 0;
  background: none;
  color: var(--s-muted);
  font: inherit;
  font-size: var(--s-small);
  text-decoration: underline;
  cursor: pointer;
}
.c-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 16px;
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: var(--s-small);
}
.c-legend i,
.c-said i {
  display: inline-block;
  width: 10px;
  height: 10px;
  margin-inline-end: 6px;
  border-radius: 3px;
  background: var(--color);
}
.c-legend[data-line="true"] i,
.c-said i {
  width: 14px;
  height: 3px;
  vertical-align: middle;
}
.c-plot {
  position: relative;
  outline-offset: 6px;
}
.c-time {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  column-gap: 10px;
  padding-top: 8px;
}
.c-side {
  display: flex;
  flex-direction: column-reverse;
  justify-content: space-between;
  text-align: end;
}
.c-side span {
  height: 0;
  line-height: 0;
}
.c-side,
.c-along {
  color: var(--s-muted);
  font-size: var(--s-small);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.c-field {
  position: relative;
  height: 14rem;
  touch-action: pan-y;
}
.c-grid {
  position: absolute;
  inset-inline: 0;
  border-top: 1px solid var(--s-border);
}
.c-grid[data-nothing="true"] {
  border-color: var(--s-outline);
}
.c-limit {
  position: absolute;
  inset-inline: 0;
  border-top: 2px dashed var(--s-text-color);
}
.c-limit span {
  position: absolute;
  inset-inline-end: 0;
  bottom: 2px;
  padding-inline: 4px;
  background: color-mix(in srgb, var(--s-background) 80%, transparent);
  font-size: var(--s-small);
}
.c-slots {
  position: absolute;
  inset: 0;
  display: flex;
}
.c-slots > div {
  position: relative;
  flex: 1;
}
.c-slots > div[data-here="true"] {
  background: color-mix(in srgb, var(--s-text-color) 6%, transparent);
}
.c-part {
  position: absolute;
  background: var(--color);
}
.c-slots .c-part {
  width: min(24px, 70%);
  inset-inline: 0;
  margin-inline: auto;
}
.c-slots .c-part[data-end="up"] {
  border-radius: 4px 4px 0 0;
}
.c-slots .c-part[data-end="down"] {
  border-radius: 0 0 4px 4px;
}
.c-lines {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
}
[dir="rtl"] .c-lines {
  transform: scaleX(-1);
}
.c-lines path {
  fill: none;
  stroke: var(--color);
  stroke-width: 2px;
  stroke-linejoin: round;
  stroke-linecap: round;
  vector-effect: non-scaling-stroke;
}
.c-lines path[data-wash] {
  fill: var(--color);
  stroke: none;
  opacity: 0.1;
}
.c-cross {
  position: absolute;
  inset-block: 0;
  border-inline-start: 1px solid var(--s-outline);
}
.c-dot {
  position: absolute;
  width: 8px;
  height: 8px;
  margin-inline-start: -6px;
  margin-bottom: -6px;
  border: 2px solid var(--s-background);
  border-radius: 50%;
  box-sizing: content-box;
  background: var(--color);
}
.c-along {
  position: relative;
  grid-column: 2;
  height: 3em;
  margin-top: 6px;
  line-height: 1.4;
}
.c-along span {
  position: absolute;
  text-align: center;
  transform: translateX(-50%);
}
[dir="rtl"] .c-along span {
  transform: translateX(50%);
}
.c-along br + * {
  opacity: 0.8;
}
@container (max-width: 680px) {
  .c-along span[data-second="true"] {
    display: none;
  }
}
.c-rows {
  display: grid;
  grid-template-columns: minmax(4rem, max-content) minmax(0, 1fr);
  gap: 10px 12px;
  align-items: center;
}
.c-rows > div:not(.c-said) {
  display: contents;
}
.c-name {
  max-width: 14rem;
  overflow-wrap: anywhere;
}
@container (max-width: 560px) {
  .c-name {
    max-width: 8rem;
  }
}
.c-row {
  position: relative;
  display: flex;
  align-items: center;
  height: 24px;
}
.c-row > div {
  position: relative;
  flex: 1;
  height: 16px;
}
.c-row .c-part {
  height: 100%;
}
.c-row .c-part[data-end="up"] {
  border-start-end-radius: 4px;
  border-end-end-radius: 4px;
}
.c-row .c-part[data-end="down"] {
  border-start-start-radius: 4px;
  border-end-start-radius: 4px;
}
.c-much {
  min-width: 4.5em;
  padding-inline-start: 8px;
  text-align: end;
  font-variant-numeric: tabular-nums;
}
.c-said {
  position: absolute;
  z-index: 2;
  top: 0;
  max-width: 80%;
  padding: 8px 12px;
  border: 1px solid var(--s-border);
  border-radius: 8px;
  background: var(--s-background);
  box-shadow: 0 4px 16px rgb(0 0 0 / 0.12);
  font-size: var(--s-small);
  pointer-events: none;
}
.c-said table {
  border-spacing: 0;
}
.c-said td {
  padding: 2px 0;
}
.c-said td:last-child {
  padding-inline-start: 16px;
  color: var(--s-text-color);
  font-weight: var(--s-strong);
  text-align: end;
  font-variant-numeric: tabular-nums;
}
.c-total {
  margin: 0;
}
.c-total b {
  display: block;
  font-size: var(--s-display);
  font-weight: var(--s-strong);
  line-height: 1.2;
}
@media (forced-colors: active) {
  .c-part,
  .c-dot,
  .c-legend i {
    forced-color-adjust: none;
  }
}
`;
