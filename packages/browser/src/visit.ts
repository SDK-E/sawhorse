import type { BrowserContext, Page } from "playwright-core";
import { isOneOf } from "./gate.ts";

/** One step on a page: what a person would do with a hand. */
export interface Step {
  do: "press" | "type" | "choose" | "enter";
  /** The part of the page, as `e12`. */
  ref: string;
  /** The words that stand on it. A person who is asked reads these. */
  name: string;
  /** What is typed or chosen. */
  text?: string | undefined;
}
/** What an agent reads of a page. */
export interface Seen {
  address: string;
  title: string;
  /** What stands there, with a `ref` for each part that can be pressed or filled. */
  page: string;
  /** So much of it comes after this. Read on with `from`. */
  more: number;
}

const LETTERS = 12_000;
const PATIENCE = 5_000;
/** A press takes this long to open something. */
const MOMENT = 250;
/** One agent opens so many addresses for one answer. */
const MOST = 40;

/** The page an agent has open for one answer, with its own cookies and nothing of anybody else. */
export class Visit {
  readonly #context: BrowserContext;
  readonly #sites: readonly string[];
  readonly #links = new Set<string>();
  #page: Page | undefined;
  #text = "";
  #opened = 0;

  constructor(context: BrowserContext, sites: readonly string[]) {
    this.#context = context;
    this.#sites = sites;
    context.setDefaultTimeout(PATIENCE);
    // What opens in a window of its own is where the person would look next.
    context.on("page", (page) => {
      this.#page = page;
      page.on("close", () => (this.#page = context.pages().at(-1)));
    });
  }

  get address(): string {
    return this.#page?.url() ?? "";
  }

  /** It stood as a link on a page that was read, so opening it says nothing that the page didn't know. */
  knows(address: string): boolean {
    return URL.canParse(address) && this.#links.has(plain(address));
  }

  async open(address: string): Promise<Seen> {
    if (!/^https?:\/\//i.test(address) || !URL.canParse(address))
      throw new Error("An address begins with https:// or http://.");
    if (++this.#opened > MOST)
      throw new Error(`${MOST} addresses were opened for this answer. Answer with what you have.`);
    const page = this.#page ?? (await this.#context.newPage());
    this.#page = page;
    const answer = await page
      .goto(address, { waitUntil: "domcontentloaded", timeout: 20_000 })
      .catch((error: Error) => {
        throw new Error(`${address} didn't open: ${shortly(error)}`);
      });
    const seen = await this.#look();
    return answer?.ok() === false ? { ...seen, title: `${answer.status()} ${seen.title}` } : seen;
  }

  read(from: number): Seen {
    const page = this.#text.slice(from, from + LETTERS);
    if (!this.#page) throw new Error(NONE);
    return { ...this.#head, page, more: Math.max(0, this.#text.length - from - LETTERS) };
  }

  /** One step after the other, each on what it says it is. The first that fails ends it. */
  async use(address: string, steps: readonly Step[]): Promise<Seen> {
    if (!this.#page) throw new Error(NONE);
    if (plain(address) !== plain(this.address))
      throw new Error(`${this.address} is open, and not ${address}. Read it first.`);
    for (const step of steps) {
      if (this.#nameOf(step.ref) !== said(step.name))
        throw new Error(
          `${step.ref} isn't "${step.name}" here, but "${this.#nameOf(step.ref) ?? "nothing"}". Read the page again.`,
        );
      await this.#do(step).catch((error: Error) => {
        throw new Error(`"${step.name}" (${step.do}) didn't work: ${shortly(error)}`);
      });
    }
    await this.#page.waitForTimeout(MOMENT).catch(() => {});
    return this.#look();
  }

  close(): Promise<void> {
    return this.#context.close();
  }

  isTrusted(address = this.address): boolean {
    return isOneOf(this.#sites, address);
  }

  async #do({ do: what, ref, text = "" }: Step): Promise<void> {
    const part = this.#page!.getByRef(ref);
    if (what === "press") await part.click();
    else if (what === "type") await part.fill(text);
    else if (what === "choose") await part.selectOption(text);
    else await part.press("Enter");
  }

  #head = { address: "", title: "" };
  async #look(): Promise<Seen> {
    const page = this.#page!;
    await page.waitForLoadState("domcontentloaded").catch(() => {});
    // Many pages fill themselves afterwards. Some never come to rest.
    await page.waitForLoadState("networkidle", { timeout: 3_000 }).catch(() => {});
    this.#text = await page.ariaSnapshot({ mode: "ai" });
    this.#head = { address: page.url(), title: await page.title() };
    for (const frame of page.frames())
      for (const link of await frame
        .locator("a[href]")
        .evaluateAll(hrefs)
        .catch(() => []))
        if (URL.canParse(link)) this.#links.add(plain(link));
    return this.read(0);
  }

  /** The words on a part, as the page was read last. */
  #nameOf(ref: string): string | undefined {
    const line = this.#text.split("\n").find((one) => one.includes(`[ref=${ref}]`));
    if (!line) return undefined;
    // Within '…' YAML writes ' twice.
    const plainly = /^\s*- '/.test(line) ? line.replaceAll("''", "'") : line;
    const [, name, text] =
      /^\s*- '?[\w-]+(?: ("(?:[^"\\]|\\.)*"))?(?: \[[^\]]*\])+'?(?:: (.*))?/.exec(plainly) ?? [];
    const shown = name ?? (text?.startsWith('"') ? text : JSON.stringify(text ?? ""));
    return said(JSON.parse(shown) as string);
  }
}

const NONE = "No page is open. Open one first.";
const hrefs = (all: (SVGElement | HTMLElement)[]): string[] =>
  all.map((one) => String((one as HTMLAnchorElement).href));
const said = (name: string): string => name.replaceAll(/\s+/g, " ").trim();
/** The part behind # never leaves the browser. */
const plain = (address: string): string => new URL(address).href.replace(/#.*$/, "");
const shortly = (error: Error): string => error.message.split("\n")[0]!.slice(0, 200);
