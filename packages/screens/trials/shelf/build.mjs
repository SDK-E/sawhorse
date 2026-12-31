// Every part in its states, and whole screens: node trials/shelf/build.mjs, then open dist/index.html, or one screen: dist/browser.html?screen=list.
// ?plain takes the plain look, ?dark and ?language=ar change the rest.
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { build } from "vite";

const here = import.meta.dirname;
const out = join(here, "dist");
await build({
  root: here,
  configFile: false,
  logLevel: "warn",
  define: { "process.env.NODE_ENV": '"production"' },
  resolve: {
    alias: [
      { find: "@sdk-e/sawhorse-screens/live", replacement: join(here, "../../src/live/index.ts") },
      { find: "@sdk-e/sawhorse-screens", replacement: join(here, "../../src/index.ts") },
    ],
  },
  build: {
    outDir: out,
    lib: { entry: join(here, "index.tsx"), formats: ["es"], fileName: () => "browser.js" },
  },
});
mkdirSync(join(out, "fonts"), { recursive: true });
for (const file of ["text.woff2", "wide.woff2"])
  copyFileSync(join(here, "theme", file), join(out, "fonts", file));
const face = (name, file, more) =>
  `@font-face{font-family:${name};src:url(fonts/${file});${more};font-display:block}`;
const page = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Parts and screens</title><link rel="icon" href="data:,"><style>
${face("Text", "text.woff2", "font-weight:430 600")}${face("Wide", "wide.woff2", "font-weight:430;font-stretch:78% 132%")}
body{margin:0}</style><div id="page"></div><script type="module" src="browser.js"></script>`;
for (const name of ["index.html", "browser.html"]) writeFileSync(join(out, name), page);
