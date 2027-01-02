export const STYLE = `
.e-box.s-box { display: block; padding: 0; }
.e-tools { padding: 6px; border-bottom: 1px solid var(--s-border); }
.e-tools > [role="toolbar"] { display: flex; flex-wrap: wrap; gap: 2px; }
.e-tools button { display: grid; place-items: center; width: 38px; height: 38px; border-radius: calc(var(--s-field-radius) / 2); color: var(--s-text-color); cursor: pointer; }
.e-tools button:hover { background: color-mix(in srgb, var(--s-text-color) 8%, transparent); }
.e-tools button[aria-pressed="true"] { background: var(--s-text-color); color: var(--s-background); }
.e-tools button:focus-visible { outline: 2px solid var(--s-text-color); outline-offset: -2px; }
.e-tools svg { width: 19px; height: 19px; }
.e-tools i { flex: none; width: 1px; margin: 8px 4px; background: var(--s-border); }
.e-link { display: flex; align-items: center; gap: 12px; padding: 4px 8px; }
.e-box .e-link input:focus-visible { outline: 0; }
.e-link input { flex: 1; min-width: 0; height: 40px; border: 0; outline: 0; background: none; color: inherit; font: inherit; }
.e-text { max-height: 65vh; padding: 14px 16px; overflow-y: auto; overscroll-behavior: contain; } /* the tools stay in sight */
.e-text > .tiptap { min-height: 7.5em; outline: 0; overflow-wrap: anywhere; }
.e-text .s-words > :first-child { margin-top: 0; }
.e-text .s-words > :last-child { margin-bottom: 0; }
.s-words :is(ol) { list-style: decimal; }
.s-words li > p { margin: 0; }
.s-words li[data-task] > p { display: contents; }
.s-words li:is([data-task], [data-checked]) { display: flex; gap: 0.6em; list-style: none; margin-inline-start: -1.4em; }
.s-words li[data-checked] > div { flex: 1; min-width: 0; }
.s-words blockquote { padding-inline-start: 1em; border-inline-start: 3px solid var(--s-border); color: var(--s-muted); }
.s-words blockquote > :last-child { margin-bottom: 0; }
.s-words :is(code, pre) { font-family: ui-monospace, monospace; font-size: 0.92em; }
.s-words pre { padding: 12px 14px; border-radius: 8px; background: color-mix(in srgb, var(--s-text-color) 6%, transparent); }
.s-words hr { border: 0; border-top: 1px solid var(--s-border); margin: 1.5em 0; }
.s-words a { color: var(--s-link); text-decoration: underline; text-underline-offset: 3px; }
.s-words :is(h3, h4, h5, h6) { font-size: 1em; }
.s-words table { border-collapse: collapse; }
.s-words :is(td, th) { border-bottom: 1px solid var(--s-border); vertical-align: top; }
.s-words :is(td, th) > p { margin: 0; }
.e-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 12px; }
.e-here { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; color: var(--s-muted); font-size: 0.85em; }
.e-here > [style] { max-width: 12em; padding: 1px 9px; border-radius: 99px; color: #fff; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.e-caret { position: relative; border-inline-start: 2px solid var(--e-color); margin-inline: -1px; }
.e-caret > span { position: absolute; bottom: 100%; inset-inline-start: -2px; padding: 1px 6px; border-radius: 4px 4px 4px 0; background: var(--e-color); color: #fff; font: 600 11px/1.5 system-ui, sans-serif; white-space: nowrap; pointer-events: none; user-select: none; z-index: 1; }
.e-turned > span { inset-inline: auto -2px; border-radius: 4px 4px 0 4px; }
.s-words img { max-width: 100%; height: auto; border-radius: calc(var(--s-field-radius) / 2); }
.s-words img.ProseMirror-selectednode { outline: 3px solid var(--s-link); outline-offset: 2px; }
.e-tools > [role="toolbar"] + .e-link { margin-top: 4px; }
.e-picture { color: var(--s-muted); text-decoration: underline dotted; }
`;
