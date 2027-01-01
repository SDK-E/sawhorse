export const STYLE = `
.m-map { border-radius: var(--s-box-radius); overflow: hidden; background: color-mix(in srgb, var(--s-text-color) 6%, transparent); isolation: isolate; }
.m-ground.m-ground { height: 100%; font: inherit; }
.m-pin, .m-many { padding: 0; cursor: pointer; }
.m-pin { width: 30px; height: 38px; } /* the library moves the button itself, so its look is turned inside */
.m-pin::before { content: ""; position: absolute; inset: 2px 2px auto; height: 26px; border: 2px solid var(--s-background); border-radius: 50% 50% 50% 0; rotate: -45deg; background: radial-gradient(circle, var(--s-background) 4px, var(--s-accent) 4.5px); box-shadow: -2px 2px 5px #0005; }
.m-many { display: grid; place-items: center; min-width: 38px; height: 38px; padding-inline: 8px; border: 2px solid var(--s-background); border-radius: 99px; background: var(--s-accent); color: var(--s-on-accent); font-size: 15px; font-weight: 600; font-variant-numeric: tabular-nums; box-shadow: 0 2px 6px #0004; }
.m-map :is(.m-pin, .m-many):focus-visible { z-index: 1; }
.m-map .maplibregl-ctrl-attrib { background: color-mix(in srgb, var(--s-background) 85%, transparent); color: var(--s-text-color); font-size: 11px; }
.m-map .maplibregl-ctrl-attrib a { color: inherit; }
.m-map .maplibregl-popup-content { padding: 12px 34px 12px 14px; border-radius: 10px; background: var(--s-background); color: var(--s-text-color); font-size: var(--s-small); }
.m-map .maplibregl-popup-content a { color: var(--s-link); font-weight: 600; }
.m-map .maplibregl-popup-close-button { width: 30px; height: 30px; color: inherit; font-size: 20px; }
.m-map .maplibregl-popup-tip { --tip: var(--s-background); }
.m-map .maplibregl-popup-anchor-bottom .maplibregl-popup-tip { border-top-color: var(--tip); }
.m-map .maplibregl-popup-anchor-top .maplibregl-popup-tip { border-bottom-color: var(--tip); }
.m-map .maplibregl-popup-anchor-left .maplibregl-popup-tip { border-right-color: var(--tip); }
.m-map .maplibregl-popup-anchor-right .maplibregl-popup-tip { border-left-color: var(--tip); }
.m-found { margin: 0; padding: 0; list-style: none; border: 1px solid var(--s-border); border-radius: 10px; overflow: hidden; }
.m-found li + li { border-top: 1px solid var(--s-border); }
.m-found button { width: 100%; padding: 11px 14px; text-align: start; cursor: pointer; }
.m-found button:hover { background: color-mix(in srgb, var(--s-text-color) 6%, transparent); }
`;
