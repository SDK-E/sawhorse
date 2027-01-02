import type { Theme } from "../theme.ts";

const css = `
.w {
  display: grid;
  grid-template-columns: 240px minmax(0, 1fr);
  min-height: 100vh;
}
.w > nav {
  position: sticky;
  top: 0;
  max-height: 100vh;
  overflow: auto;
  padding: 22px 14px 40px;
  background: var(--s-subtle);
  font-size: 15px;
}
.w > nav a {
  display: block;
  padding: 5px 10px;
  border-radius: 6px;
  color: inherit;
  text-decoration: none;
}
.w > nav > a:first-child {
  font-size: 20px;
  font-weight: 700;
}
.w > nav a[aria-current] {
  background: var(--s-accent);
  color: var(--s-on-accent);
}
.w > nav h2 {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 12px 0 0 10px;
  color: var(--s-muted);
}
.w > div,
.w-steps,
.w-facts {
  display: grid;
  gap: 14px;
  align-content: start;
}
.w > div {
  max-width: 1000px;
  padding: 26px 34px 90px;
}
.w section {
  margin-top: 14px;
}
.w h1 {
  font-size: 32px;
  font-weight: 750;
  letter-spacing: -0.04em;
}
.w :is(pre, code) {
  font: 14px/1.6 ui-monospace, monospace;
}
.w pre,
.w-note {
  margin: 0;
  padding: 12px 14px;
  border-radius: 6px;
  background: var(--s-subtle);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.w-note {
  background: #ffd873;
  color: #33250a;
}
.w-note[data-bad] {
  background: var(--s-danger);
  color: var(--s-background);
}
.w [data-status] {
  --w: var(--s-accent);
}
.w [data-status="failed"] {
  --w: var(--s-danger);
}
.w [data-status="waiting"] {
  --w: #ffb800;
}
.w [data-status="running"] {
  --w: var(--s-outline);
}
.w-call {
  border-bottom: 1px solid var(--s-border);
}
.w-call > button,
.w-step > summary {
  display: grid;
  grid-template-columns: 11px 40px minmax(0, 1fr) auto auto;
  gap: 12px;
  align-items: center;
  width: 100%;
  padding: 11px 6px;
}
.w-call > button:hover {
  background: var(--s-subtle);
}
.w-call > button > i {
  height: 11px;
  border-radius: 9px;
  background: var(--w);
}
.w-call > button > span {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.w-steps {
  padding: 6px 6px 26px;
}
.w-step > summary {
  grid-template-columns: minmax(90px, 22%) minmax(0, 1fr) 64px;
  padding: 5px 0;
}
.w-step > summary > i {
  position: relative;
  height: 12px;
  border-radius: 3px;
  background: var(--s-subtle);
}
.w-step > summary > i > b {
  position: absolute;
  height: 100%;
  min-width: 4px;
  border-radius: 3px;
  background: var(--w);
}
@media (max-width: 760px) {
  .w {
    display: block;
  }
  .w > nav {
    display: flex;
    padding: 10px 14px;
    overflow-x: auto;
    white-space: nowrap;
  }
  .w > nav > h2,
  .w-call > button > small:nth-of-type(2) {
    display: none;
  }
  .w > div {
    padding: 20px 18px 80px;
  }
  .w-call > button {
    grid-template-columns: 11px 30px minmax(0, 1fr) auto;
  }
}
`;

/** The window looks like itself, whatever the project looks like. */
export const look: Theme = {
  light: {
    background: "#fbfdfc",
    subtle: "#e6efeb",
    text: "#12352b",
    muted: "#4d6a60",
    border: "#d3dfda",
    accent: "#1f4bd1",
    link: "#1f4bd1",
  },
  dark: {
    background: "#10231d",
    subtle: "#1b362d",
    text: "#e8f2ed",
    muted: "#a5bfb4",
    border: "#294a3e",
    accent: "#a9bfff",
    link: "#b5c8ff",
  },
  radius: { button: 6, field: 6, box: 6 },
  phone: { text: 16, margin: 0 },
  desktop: { text: 16, margin: 0 },
  css,
};
