import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { Browser } from "playwright-core";
import { afterAll, beforeAll, expect, it } from "vitest";
import { openBrowser } from "../src/try/browser.ts";
import { visit } from "../src/try/visitor.ts";

const PAGES: Record<string, string> = {
  "/": `<a href="/empty">Empty</a><a href="/press">Press</a><a href="/good">Good</a><a href="/gone">Gone</a>`,
  "/empty": "",
  "/press": `<button type="button" onclick="thing.that.is.not()">Press</button>`,
  "/good": `<form action="/good"><input name="a"><button type="submit">Send</button></form>`,
};
let server: Server;
let browser: Browser;
beforeAll(async () => {
  server = createServer(({ url = "" }, answer) => {
    const words = PAGES[url.split("?")[0] as string];
    answer.writeHead(words === undefined ? 404 : 200, { "content-type": "text/html" });
    answer.end(`<link rel="icon" href="data:,"><div id="root">${words ?? "Nothing here"}</div>`);
  }).listen(0);
  browser = await openBrowser();
}, 120_000);
afterAll(async () => {
  await browser.close();
  server.close();
});

const said = () =>
  [
    "  /many is empty for search engines: too much",
    "count-orders, call 7: TypeError: model.list is not a function",
    "    at count (orders.ts:3:1)",
    "count-orders, call 9: TypeError: model.list is not a function",
    "",
  ].join("\n");

it("opens what is linked, presses what can be pressed, and says what was wrong", async () => {
  const at = `http://localhost:${(server.address() as AddressInfo).port}`;
  expect(
    await visit(browser, { at, pid: 0, said, lives: () => true, stop: async () => {} }, false),
  ).toEqual([
    "/empty: was sent without its words",
    "/empty: is empty in the browser",
    "/press: ReferenceError: thing is not defined",
    "/gone: answers 404",
    "/many is empty for search engines: too much",
    "count-orders broke: TypeError: model.list is not a function",
  ]);
});
