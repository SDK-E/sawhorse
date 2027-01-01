import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { markdownModule } from "../src/markdown.ts";
import { viteConfig } from "../src/vite.ts";

it("gets the pages of add-ons ready before anybody opens one, so that the first visit isn't loaded twice", () => {
  const root = mkdtempSync(join(tmpdir(), "first-"));
  onTestFinished(() => rmSync(root, { recursive: true }));
  const put = (file: string, what: unknown) => {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), JSON.stringify(what));
  };
  put("package.json", { dependencies: { map: "1.0.0", react: "19.0.0" } });
  put("node_modules/react/package.json", { exports: { ".": "./react.js", "./pages/a": "./a.js" } });
  put("node_modules/map/package.json", {
    peerDependencies: { sawhorse: "1" },
    exports: {
      ".": "./index.js",
      "./react": "./react.js",
      "./page": "./page.js",
      "./pages/*": "./pages/*.js",
      "./check": "./check.js",
      "./package.json": "./package.json",
    },
  });
  const { optimizeDeps } = viteConfig({ root, dev: true, things: () => [] });
  expect(optimizeDeps?.include?.filter((one) => !one.startsWith("sawhorse/"))).toEqual([
    "map/react",
    "map/page",
    "map/pages/*",
  ]);
});

it("takes nothing into a page made of Markdown that isn't ready yet", () => {
  const from = [...markdownModule("# Hello", true).matchAll(/from "([^"]+)"/g)].map(
    ([, one]) => one,
  );
  expect(from).toEqual(["sawhorse/jsx-runtime", "sawhorse/react"]);
});
