/** How the parts look. Colors, sizes and corners come from the theme, as `--s-…`. */
export const styles = `
.s-theme {
  position: relative;
  background: var(--s-background);
  color: var(--s-text-color);
  font: var(--s-regular) var(--s-text) / 1.4 var(--s-font);
  letter-spacing: -0.01em;
  -webkit-font-smoothing: antialiased;
  -webkit-text-size-adjust: 100%;
  -webkit-tap-highlight-color: transparent;
}
#root > .s-theme {
  min-height: 100dvh;
}
.s-theme *,
.s-theme *::before,
.s-theme *::after {
  box-sizing: border-box;
}
.s-theme[dir="rtl"] * {
  letter-spacing: 0 !important;
}
:where(.s-theme) :where(button, input, textarea) {
  margin: 0;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  letter-spacing: inherit;
  text-align: start;
}
:where(.s-theme) :where(p, h1, h2, dl, dd, ol) {
  margin: 0;
  padding: 0;
  font-weight: inherit;
  font-size: inherit;
  list-style: none;
  overflow-wrap: break-word;
}
:where(.s-theme) :where(button, a, label, summary) {
  cursor: pointer;
}
:where(.s-theme) :where(b) {
  font-weight: var(--s-strong);
}
:where(.s-theme) :where(small) {
  color: var(--s-muted);
  font-size: var(--s-small);
}
:where(.s-theme) :where(a:not(.s-to), .s-ghost) {
  color: var(--s-link);
  text-decoration: underline 1.5px;
  text-underline-offset: 0.28em;
}
.s-to {
  color: inherit;
  text-decoration: none;
}
.s-theme :focus-visible,
.s-theme [data-focus-visible] {
  outline: 3px solid var(--s-text-color);
  outline-offset: 3px;
  border-radius: 6px;
}
@media (prefers-reduced-motion: reduce) {
  .s-theme * {
    animation: none !important;
  }
}

/* Room */
.s-page {
  max-width: 760px;
  margin: 0 auto;
  padding: 30px var(--s-margin) 90px;
  box-sizing: content-box !important;
}
.s-shell .s-page,
.s-page[data-wide] {
  max-width: 1336px;
}
.s-page:not([data-wide]) > * {
  max-width: 760px;
}
.s-back {
  margin: 0 0 16px;
}
.s-back .s-ghost {
  text-decoration: none;
}
.s-beside {
  display: grid;
  gap: var(--s-gap-lg);
}
.s-column {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.s-row,
.s-between,
.s-confirm,
.s-segments {
  display: flex;
  flex-wrap: wrap;
}
.s-row {
  align-items: center;
  column-gap: 22px;
}
.s-between {
  justify-content: space-between;
  align-items: baseline;
  gap: 4px 18px;
}
.s-column > section:not(:first-child) {
  margin-top: calc(var(--s-gap-lg) - var(--s-gap-md));
}
.s-section-head {
  font-size: var(--s-small);
  margin-bottom: 8px;
}
.s-banner {
  padding: 9px var(--s-margin);
  border-bottom: 1px solid var(--s-border);
  font-size: var(--s-small);
}

/* The menu around the pages */
.s-shell {
  display: flex;
  flex-direction: column;
  min-height: 100dvh;
}
.s-shell > nav {
  position: sticky;
  z-index: 5;
  bottom: 0;
  order: 9;
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 0 10px;
  min-height: 56px;
  padding: 0 var(--s-margin);
  border-top: 1px solid var(--s-border);
  background: var(--s-background);
  font-size: min(var(--s-small), 20px);
}
.s-shell > nav > a {
  display: flex;
  align-items: center;
  min-height: 44px;
  color: var(--s-muted);
  text-decoration: none;
  white-space: nowrap;
}
.s-shell > nav small {
  margin-inline-start: 0.4em;
  padding: 0.1em 0.5em;
  border-radius: 99px;
  background: var(--s-accent);
  color: var(--s-on-accent);
  font-size: 0.78em;
}
.s-name,
:is(div, button).s-box {
  display: flex;
  align-items: center;
  gap: 10px;
}
.s-name > :is(img, svg) {
  height: 1.7em;
}
.s-shell > .s-name {
  padding: 14px 20px 0;
}
.s-shell > div {
  flex: 1;
  outline: 0 !important;
}
.s-skip {
  position: absolute;
  z-index: 9;
  top: -80px;
  padding: 12px 20px;
  background: var(--s-background);
}
.s-skip:focus {
  top: 12px;
}

/* Words */
.s-unseen {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
.s-small,
.s-agent header {
  font-size: var(--s-small);
}
.s-large {
  font-size: var(--s-large);
  line-height: 1.4;
  letter-spacing: -0.02em;
}
.s-title {
  font-size: var(--s-title);
  line-height: 1.2;
  letter-spacing: -0.03em;
}
.s-display {
  font-size: var(--s-display);
  line-height: 1.06;
  letter-spacing: -0.035em;
}
[dir="rtl"] .s-display {
  line-height: 1.34;
}
.s-section-title {
  font-size: var(--s-medium);
  font-weight: var(--s-strong);
}
.s-words {
  line-height: 1.6;
}
.s-words > * {
  margin: 0 0 1em;
}
.s-words > :is(h1, h2, h3) {
  margin: 1.5em 0 0.5em;
  font-size: var(--s-medium);
  font-weight: var(--s-strong);
}
.s-words :is(ul, ol) {
  padding-inline-start: 1.4em;
  list-style: revert;
}
.s-words :is(td, th) {
  padding: 6px 16px 6px 0;
  text-align: start;
}
.s-words img {
  max-width: 100%;
}
[data-strong="true"] {
  font-weight: var(--s-strong);
}
.s-muted,
[data-muted="true"],
.s-status {
  color: var(--s-muted);
}
.s-status {
  max-width: 36em;
  font-size: var(--s-small);
}
.s-status > p {
  margin-top: 8px;
}
.s-shell > nav > [aria-current="page"],
[data-urgent="true"] {
  color: var(--s-text-color);
  font-weight: var(--s-strong);
}
.s-status > [data-urgent="true"]::before {
  content: "!";
  display: inline-grid;
  place-items: center;
  width: 1.3em;
  height: 1.3em;
  margin-inline-end: 0.5em;
  border-radius: 50%;
  background: var(--s-danger);
  color: var(--s-background);
  font-size: 0.86em;
}
.s-working > span {
  animation: s-breathe 1.2s ease-in-out infinite alternate;
}
@keyframes s-breathe {
  to {
    opacity: 0.45;
  }
}

/* Buttons */
.s-primary {
  display: inline-block;
  max-width: 100%;
  min-height: 54px;
  padding: 14px 30px;
  border-radius: var(--s-button-radius);
  background: var(--s-accent);
  color: var(--s-on-accent);
  font-size: var(--s-medium);
  font-weight: var(--s-strong);
  line-height: 1.25;
  text-align: center;
  text-decoration: none;
  align-self: flex-start;
}
.s-primary[data-pressed] {
  transform: scale(0.97);
}
.s-ghost {
  position: relative;
  width: fit-content;
}
.s-ghost::after {
  content: "";
  position: absolute;
  inset: 50% 0 auto;
  height: 44px;
  transform: translateY(-50%);
}
.s-confirm {
  gap: 2px;
  max-width: 30em;
  overflow: hidden;
  border-radius: var(--s-button-radius);
}
.s-confirm .s-button {
  flex: 1 1 8em;
  padding: 14px 20px;
  border-radius: 0;
}
.s-dots {
  flex: none;
  width: 44px;
  height: 44px;
  margin-inline-end: -12px;
  text-align: center;
}

/* What lies over the page */
.s-popover {
  min-width: max(13em, var(--trigger-width, 0px));
  max-width: min(26em, calc(100vw - 24px));
  overflow: auto;
  border-radius: var(--s-field-radius);
  background: var(--s-background);
  box-shadow: 0 0 0 1px var(--s-border), 0 10px 30px #0000001f;
}
.s-options {
  padding: 6px;
  outline: 0 !important;
}
.s-options > * {
  display: block;
  min-height: 44px;
  padding: 10px 12px;
  border-radius: calc(var(--s-field-radius) - 3px);
  color: inherit;
  text-decoration: none;
  cursor: pointer;
}
.s-options > :is([data-focused], [data-hovered]) {
  background: var(--s-subtle);
}
.s-options > [data-selected]::after {
  content: "✓";
  float: inline-end;
}
.s-options > [data-danger] {
  color: var(--s-danger);
}
.s-options small,
.s-option small,
.s-line small {
  display: block;
}
.s-overlay {
  position: fixed;
  z-index: 20;
  inset: 0;
  background: var(--s-overlay);
  animation: s-fade 0.2s;
}
.s-overlay[data-exiting] {
  animation: s-fade 0.2s reverse forwards;
}
.s-sheet {
  position: absolute;
  inset: auto 0 0;
  display: flex;
  max-height: 88%;
  border-radius: var(--s-box-radius) var(--s-box-radius) 0 0;
  background: var(--s-background);
  animation: s-rise 0.28s cubic-bezier(0.2, 0.9, 0.25, 1);
}
.s-sheet > * {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  outline: 0 !important;
}
.s-sheet header {
  padding: 18px var(--s-margin) 6px;
}
.s-sheet-body {
  overflow: hidden auto;
  overscroll-behavior: contain;
  padding: 12px var(--s-margin) 34px;
}
@keyframes s-fade {
  from {
    opacity: 0;
  }
}
@keyframes s-rise {
  from {
    transform: translateY(100%);
  }
}

/* Lists and tables */
.s-option,
.s-list [role="row"] {
  display: flex;
  align-items: center;
  gap: 14px;
  min-height: 44px;
  padding: 12px 0;
  border-top: 1px solid var(--s-border);
  color: inherit;
  text-decoration: none;
}
.s-ghost[data-pressed],
.s-list [data-pressed] {
  opacity: 0.5;
}
.s-line,
.s-option > span {
  flex: 1;
  min-width: 0;
}
.s-line > :first-child,
.s-facts dd {
  flex: 1 1 8em;
  min-width: 0;
  overflow-wrap: break-word;
}
.s-end {
  font-size: var(--s-medium);
  text-align: end;
}
.s-table {
  width: 100%;
  border-collapse: collapse;
  font-variant-numeric: tabular-nums;
}
.s-table :is(th, td) {
  padding: 11px 0;
  padding-inline-start: 20px;
  border-bottom: 1px solid var(--s-border);
  font-weight: inherit;
  text-align: start;
}
.s-table .s-far {
  text-align: end;
}
.s-calendar th,
.s-table thead th,
.s-agent summary {
  color: var(--s-muted);
  font-size: var(--s-small);
}
.s-table [aria-sort] {
  cursor: pointer;
  white-space: nowrap;
}
.s-table [aria-sort]::after {
  content: "↑";
  position: absolute;
  margin-inline-start: 2px;
  opacity: 0;
}
.s-table [aria-sort="descending"]::after {
  content: "↓";
}
.s-table :is([aria-sort$="ending"], [aria-sort][data-hovered])::after {
  opacity: 1;
}
.s-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: end;
  gap: 14px 22px;
  margin-bottom: 18px;
}
.s-filters > .s-field {
  flex: 1 1 9em;
  max-width: 15em;
}
.s-table tr > :first-child,
.s-table .s-pick + * {
  padding-inline-start: 0;
  font-weight: var(--s-strong);
  text-align: start;
}
:is(.s-list, .s-table) :is([data-hovered], [data-href]) {
  cursor: pointer;
}
.s-table .s-pick {
  width: 36px;
  padding-inline: 0 10px;
}
.s-pick label {
  display: grid;
  padding: 8px 0;
  cursor: pointer;
}
.s-many {
  position: sticky;
  z-index: 2;
  bottom: 12px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 14px;
  margin-top: 12px;
  padding: 8px 14px;
  border: 1px solid var(--s-border);
  border-radius: var(--s-field-radius);
  background: var(--s-background);
}
.s-handle {
  margin-inline-start: -8px;
  padding: 8px;
  border: 0;
  background: none;
  color: var(--s-muted);
}
.s-list [draggable="true"] {
  cursor: grab;
}
.s-list [data-dragging] {
  opacity: 0.4;
}
.s-list .react-aria-DropIndicator[data-drop-target] {
  outline: 1px solid var(--s-accent);
}
.s-facts {
  display: grid;
  gap: 10px;
}
.s-facts dt {
  flex: 0 0 7.2em;
  color: var(--s-muted);
}
.s-empty > i {
  height: 0.72em;
  border-radius: 3px;
  background: var(--s-border);
  animation: s-fade 0.2s 0.3s both;
}
.s-empty[data-loading] > p {
  animation: s-fade 0.2s 2s both;
}

/* Fields */
.s-field > .react-aria-Label {
  display: block;
  margin-bottom: 7px;
  color: var(--s-muted);
  font-size: var(--s-small);
}
.s-box {
  width: 100%;
  min-height: 54px;
  padding: 14px 16px;
  border-radius: var(--s-field-radius);
  box-shadow: inset 0 0 0 1px var(--s-outline);
  font-size: var(--s-medium);
  line-height: 1.35;
}
.s-box:is(:focus, :focus-within) {
  outline: 0;
  box-shadow: inset 0 0 0 2px var(--s-text-color);
}
.s-theme textarea {
  field-sizing: content;
  resize: none;
}
.s-theme ::placeholder {
  color: var(--s-muted);
  opacity: 1;
}
[data-invalid] > .s-box {
  box-shadow: inset 0 0 0 1px var(--s-outline), inset 0 -4px 0 var(--s-danger);
}
.s-box.s-column {
  align-items: stretch;
}
.s-box > :first-child {
  flex: 1;
  min-width: 0;
  outline: 0;
}
.s-box [role="spinbutton"] {
  display: inline;
  padding: 2px;
}
.s-arrow {
  flex: none;
  width: 44px;
  text-align: center;
}
[dir="rtl"] .s-arrow {
  transform: scaleX(-1);
}
.s-tick {
  display: block;
  flex: none;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  box-shadow: inset 0 0 0 1.5px var(--s-outline);
  font: 700 15px / 26px system-ui;
  text-align: center;
}
[data-selected] > .s-tick,
.s-segments > [data-selected],
.s-calendar td > [data-selected],
.s-box [role="spinbutton"][data-focused] {
  box-shadow: none;
  background: var(--s-accent);
  color: var(--s-on-accent);
}
[data-selected] > .s-tick::before {
  content: "✓";
}
.s-segments > [data-selected] {
  font-weight: var(--s-strong);
}
.s-segments {
  width: fit-content;
  padding: 4px;
  border-radius: var(--s-button-radius);
  background: var(--s-subtle);
}
.s-segments > * {
  display: flex;
  align-items: center;
  min-height: 44px;
  padding: 8px 16px;
  border-radius: calc(var(--s-button-radius) - 4px);
  color: var(--s-muted);
}
.s-calendar {
  padding: 14px;
}
.s-calendar table {
  width: 100%;
  min-width: 300px;
}
.s-calendar td > * {
  width: 44px;
  margin: auto;
  border-radius: 50%;
  line-height: 44px;
  text-align: center;
  cursor: pointer;
}
.s-calendar td > [data-disabled] {
  color: var(--s-outline);
  text-decoration: line-through;
}
.s-calendar td > [data-outside-month] {
  visibility: hidden;
}

/* Talk */
.s-message {
  display: flex;
  gap: 12px;
}
.s-message b {
  color: var(--s-text-color);
}
.s-message[data-mine="true"] {
  margin-inline-start: 18%;
  padding-inline-start: 14px;
  border-inline-start: 1.5px solid var(--s-text-color);
}
.s-chat-input textarea {
  width: 100%;
  max-height: 8.4em;
  outline: 0;
}
.s-chat-input .s-primary {
  margin-inline-start: auto;
}
.s-chat-input [data-empty] .s-primary {
  opacity: 0.45;
}
.s-agent {
  --s-text-color: var(--s-on-ai);
  --s-link: var(--s-on-ai);
  --s-accent: var(--s-on-ai);
  --s-on-accent: var(--s-ai);
  --s-background: var(--s-ai);
  --s-danger: var(--s-on-ai);
  --s-muted: color-mix(in srgb, var(--s-on-ai) 68%, var(--s-ai));
  --s-outline: color-mix(in srgb, var(--s-on-ai) 55%, var(--s-ai));
  --s-border: color-mix(in srgb, var(--s-on-ai) 22%, var(--s-ai));
  padding: 20px 24px 22px;
  border-radius: var(--s-box-radius);
  background: var(--s-ai);
  color: var(--s-on-ai);
}
.s-agent > * + * {
  margin-top: 14px;
}
.s-answer > * + * {
  margin-top: 0.7em;
}
.s-answer p {
  white-space: pre-line;
}
.s-answer :is(ul, ol) {
  padding-inline-start: 1.3em;
  list-style: disc;
}
.s-answer ol {
  list-style: decimal;
}
.s-answer h3 {
  margin-bottom: -0.4em;
  font-size: 1em;
}
:is(.s-words, .s-answer) :is(table, pre) {
  display: block;
  border-collapse: collapse;
  overflow-x: auto;
}
:is(.s-words, .s-answer) pre {
  padding: 12px 14px;
  border-radius: var(--s-field-radius);
  background: color-mix(in srgb, var(--s-text-color) 10%, transparent);
}
.s-answer :is(td, th) {
  padding: 6px 14px 6px 0;
  border-bottom: 1px solid var(--s-border);
  text-align: start;
}
.s-agent header b {
  padding-inline-start: 0.55em;
  border-inline-start: 3px solid;
  line-height: 1.05;
}

/* Where there is room */
@media (min-width: 620px) {
  .s-beside {
    grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
  }
  .s-shell > nav {
    top: 0;
    bottom: auto;
    order: -1;
    justify-content: flex-start;
    gap: 0 22px;
    min-height: 60px;
    border: 0;
    border-bottom: 1px solid var(--s-border);
    font-size: var(--s-text);
  }
  .s-shell > .s-name {
    display: none;
  }
  .s-shell > nav > b {
    margin-inline-end: 18px;
  }
  .s-user {
    margin-inline-start: auto;
  }
  .s-side {
    inset: 0 0 0 auto;
    width: 600px;
    max-width: 100%;
    max-height: none;
    border-radius: 0;
    animation-name: s-side;
  }
  [dir="rtl"] .s-side {
    inset: 0 auto 0 0;
  }
  .s-side header {
    padding: 34px 60px 20px;
  }
  .s-side .s-sheet-body {
    padding: 6px 60px 50px;
  }
  @keyframes s-side {
    from {
      transform: translateX(100%);
    }
  }
}

/* On a phone what opens comes from below, and a row of a table stands by itself */
@media (max-width: 619px) {
  .s-popover {
    position: fixed !important;
    inset: auto 0 0 !important;
    max-width: none;
    max-height: 88% !important;
    padding: 12px 10px 34px;
    border-radius: var(--s-box-radius) var(--s-box-radius) 0 0;
    box-shadow: 0 0 0 100vmax var(--s-overlay);
    animation: s-rise 0.28s cubic-bezier(0.2, 0.9, 0.25, 1);
  }
  .s-shell > nav > b {
    display: none;
  }
  .s-table :is(tbody, tr, td, th) {
    display: block;
    padding: 2px 0;
    border: 0;
    text-align: start;
  }
  .s-table thead :not([aria-sort], tr),
  .s-table thead:not(:has([aria-sort])) {
    display: none;
  }
  .s-table .s-far {
    text-align: start;
  }
  .s-table thead tr {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 18px;
  }
  .s-table tr {
    padding: 11px 0;
    border-bottom: 1px solid var(--s-border);
  }
  .s-table tr:has(> .s-pick) {
    position: relative;
    padding-inline-start: 36px;
  }
  .s-table .s-pick {
    position: absolute;
    inset-block-start: 4px;
    inset-inline-start: 0;
  }
  .s-table td:not(.s-pick)::before {
    content: attr(data-label);
    display: inline-block;
    min-width: 7.2em;
    margin-inline-end: 0.8em;
    color: var(--s-muted);
  }
}
`;
