import type { Browser, BrowserContext, Page } from "playwright-core";
import type { Running } from "./project.ts";

const MOST_PAGES = 30;
const MOST_BUTTONS = 8;
/** What would end the visit, or lead out of it. */
const NOT_PRESSED = /sign out|log out|delete my account/i;
/** A form that is refused, or a page for others, is no fault. */
const NO_FAULT = /Failed to load resource: the server responded with a status of 4/;
const MAIL = "keeper@example.com";

/**
 * Goes through a running project as somebody who sees it for the first time: opens every page it finds a
 * link to, presses what can be pressed and sends every form. Gives back all that was wrong, in sentences.
 */
export async function visit(
  browser: Browser,
  { at, said }: Running,
  signsIn: boolean,
  look: (page: Page, path: string) => Promise<unknown> = async () => {},
): Promise<string[]> {
  const wrong = new Set<string>();
  const context = await browser.newContext({ locale: "en-GB", timezoneId: "Europe/Paris" });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  page.setDefaultNavigationTimeout(30_000);
  let where = "/";
  const note = (what: string) => wrong.add(`${where}: ${what.split("\n")[0]?.slice(0, 300)}`);
  listen(page, note);

  const toSee = ["/"];
  if (signsIn) {
    if (!(await signIn(page, at, said))) return [];
    if ((await context.request.get(`${at}/account`)).ok()) toSee.push("/account");
  }
  const lookFor = lookerFor(context, at, note);
  for (const path of toSee) {
    where = path;
    await openPage(page, at + path, note);
    await look(page, path);
    const links = await page
      .locator("a[href^='/']")
      .evaluateAll((all) => all.map((one) => one.getAttribute("href")));
    for (const link of links) {
      const next = new URL(link as string, at).pathname;
      await lookFor(link as string);
      if (!toSee.includes(next) && !next.startsWith("/api/") && toSee.length < MOST_PAGES)
        toSee.push(next);
    }
    await pressAll(page, at + path);
  }
  await context.close();
  for (const [line] of said().matchAll(/^.*is empty for search engines.*$/gm))
    wrong.add(line.trim());
  for (const line of brokenIn(said())) wrong.add(line);
  return [...wrong];
}

/** Jobs and listeners that broke with nobody looking: the program writes a line for each, and a page may never show it. */
export const brokenIn = (said: string): string[] => [
  ...new Set(
    [...said.matchAll(/^\s*(\S+), call \S+: (.+)$/gm)]
      .filter(([, , why]) => !why!.includes(NO_KEY))
      .map(([, name, why]) => `${name} broke: ${why}`),
  ),
];
/** What the company behind a model answers: no project that is tried has a key for one. */
const NO_KEY = "invalid x-api-key";

/** All that goes wrong in a browser without anybody pressing anything. */
function listen(page: Page, note: (what: string) => void): void {
  page.on("pageerror", (error) => note(String(error)));
  page.on(
    "console",
    (line) => line.type() === "error" && !NO_FAULT.test(line.text()) && note(line.text()),
  );
  page.on(
    "response",
    (answer) => answer.status() >= 500 && note(`${answer.status()} from ${answer.url()}`),
  );
  page.on("dialog", (dialog) => void dialog.dismiss());
  page.on("websocket", (line) =>
    line.on("framereceived", ({ payload }) => {
      if (String(payload).includes('"full-reload"')) note("loads again by itself");
    }),
  );
}

/** While a project is being built, the page before may load itself again just now: then it goes once more. */
async function go(page: Page, address: string): Promise<void> {
  await page.goto(address).catch((error: Error) => {
    if (!error.message.includes("interrupted by another navigation")) throw error;
    return page.goto(address);
  });
}

/** The page as it was sent has to hold its words, and still hold them once the browser has taken it over. */
async function openPage(page: Page, address: string, note: (what: string) => void): Promise<void> {
  const sent = await page.context().request.get(address);
  if (sent.status() >= 400) note(`answers ${sent.status()}`);
  if (/<div id="root">\s*<\/div>/.test(await sent.text())) note("was sent without its words");
  await go(page, address);
  await page.waitForTimeout(400);
  if (!(await page.locator("body").innerText()).trim()) note("is empty in the browser");
}

/** Each button on a page as it was opened, then each form with something in it, then what one writes in without a form. */
async function pressAll(page: Page, address: string): Promise<void> {
  const buttons = page.locator("button:visible:enabled:not([type=submit])");
  const count = Math.min(await buttons.count(), MOST_BUTTONS);
  for (let n = 0; n < count; n++) {
    const button = buttons.nth(n);
    const name = await button.innerText({ timeout: 500 }).catch(() => "sign out");
    if (NOT_PRESSED.test(name)) continue;
    await button.click({ timeout: 1000 }).catch(() => {});
    await settle(page);
    await go(page, address);
    await settle(page);
  }
  const forms = await page.locator("form:visible").count();
  for (let n = 0; n < forms; n++) {
    await fill(page, n);
    await settle(page);
    await go(page, address);
    await settle(page);
  }
  if (forms === 0) await write(page, address);
}

/** A text that saves by itself. */
async function write(page: Page, address: string): Promise<void> {
  const open = page.locator("[contenteditable=true]:visible");
  if ((await open.count()) === 0) return;
  await open
    .first()
    .fill("A first try of it", { timeout: 500 })
    .catch(() => {});
  await settle(page);
  await go(page, address);
  await settle(page);
}

async function fill(page: Page, n: number): Promise<void> {
  const form = page.locator("form:visible").nth(n);
  for (const field of await form.locator(WRITTEN).all()) {
    const type =
      (await field.getAttribute("type", { timeout: 500 }).catch(() => "hidden")) ?? "text";
    await field.fill(ANSWERS[type] ?? "A first try of it", { timeout: 500 }).catch(() => {});
  }
  await form
    .locator("button[type=submit]")
    .first()
    .click({ timeout: 1000 })
    .catch(() => {});
}
const WRITTEN = "input:visible, textarea:visible, [contenteditable=true]:visible";
const ANSWERS: Record<string, string> = {
  email: "ann@example.com",
  number: "3",
  date: "2026-05-04",
  time: "10:30",
  "datetime-local": "2026-05-04T10:30",
  tel: "+33 1 23 45 67 89",
  url: "https://example.com",
};

/** With the code that stands in the log while nobody sends mail. False where there is nothing to sign in to. */
async function signIn(page: Page, at: string, said: () => string): Promise<boolean> {
  const answer = await page.goto(`${at}/sign-in`);
  if (answer?.status() === 404) return false;
  await page.getByRole("textbox").first().fill(MAIL);
  await page.keyboard.press("Enter");
  for (let wait = 0; wait < 40 && !/\b\d{6}\b/.test(said()); wait++) await page.waitForTimeout(100);
  const code = said()
    .match(/\b\d{6}\b/g)
    ?.at(-1);
  if (!code) throw new Error("no code to sign in with came");
  await page.locator("input[autocomplete=one-time-code]").fill(code);
  await page.keyboard.press("Enter");
  // Some ask a newcomer for a name before they let them in. Nobody waits for that.
  const name = page.locator("input[autocomplete=name]");
  const typed = name.fill("Ann").then(() => page.keyboard.press("Enter"));
  typed.catch(() => {});
  await page.waitForURL((url) => url.pathname !== "/sign-in");
  return true;
}

const settle = (page: Page): Promise<void> => page.waitForTimeout(150);

/** Looks whether the file behind a link is there, such as a picture or a paper. Each is asked for once. */
function lookerFor({ request }: BrowserContext, at: string, note: (what: string) => unknown) {
  const asked = new Set<string>();
  return async (link: string) => {
    const { pathname } = new URL(link, at);
    if (!pathname.startsWith("/api/") || asked.has(pathname)) return;
    asked.add(pathname);
    const status = (await request.get(at + link)).status();
    if (status >= 400) note(`its link ${pathname} answers ${status}`);
  };
}
