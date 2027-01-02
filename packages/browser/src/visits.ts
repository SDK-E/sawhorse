import { existsSync } from "node:fs";
import { chromium, type Browser } from "playwright-core";
import { Gate } from "./gate.ts";
import { Visit } from "./visit.ts";

/** So long a page stays open when nothing happens, as while a person is asked. */
const IDLE = 30 * 60_000;

export interface VisitsOptions {
  sites: readonly string[];
  most: number;
  program: string | undefined;
  language: string;
}
interface Place {
  visit: Promise<Visit>;
  busy: number;
  closing?: NodeJS.Timeout;
}

/** Where Debian and its relatives put it. A Chrome of its own maker is found by itself. */
const CHROMIUM = ["/usr/bin/chromium", "/usr/bin/chromium-browser"];
const NO_CHROME = "Install Chrome, or: pnpm dlx playwright-core install --with-deps chromium";
const NO_WALLS =
  "Chrome may not put up its walls in this container. Start it with --security-opt seccomp=unconfined: sawhorse docs browser";
/** One browser for the project, and in it a place for each answer an agent is at work on. It starts with the first page and ends with the last. */
export class Visits {
  readonly #options: VisitsOptions;
  readonly #open = new Map<string, Place>();
  readonly #known = new Map<string, Visit>();
  readonly #waiting: (() => void)[] = [];
  #browser: Promise<{ browser: Browser; gate: Gate }> | undefined;

  constructor(options: VisitsOptions) {
    this.#options = options;
  }

  /** What is open for this answer now. */
  of(answer: string): Visit | undefined {
    return this.#known.get(answer);
  }

  async in<T>(answer: string, work: (visit: Visit) => Promise<T> | T): Promise<T> {
    const place = await this.#place(answer);
    clearTimeout(place.closing);
    place.busy++;
    try {
      const visit = await place.visit;
      this.#known.set(answer, visit);
      return await work(visit);
    } finally {
      place.busy--;
      place.closing = setTimeout(() => void this.#close(answer), IDLE).unref();
      this.#waiting.shift()?.();
    }
  }

  async close(): Promise<void> {
    await Promise.all([...this.#open.keys()].map((answer) => this.#close(answer)));
  }

  async #place(answer: string): Promise<Place> {
    for (;;) {
      const there = this.#open.get(answer);
      if (there) return there;
      if (this.#open.size < this.#options.most) break;
      const [idle] = [...this.#open].find(([, { busy }]) => busy === 0) ?? [];
      if (idle) await this.#close(idle);
      else await new Promise<void>((go) => this.#waiting.push(go));
    }
    const made: Place = { visit: this.#begin(), busy: 0 };
    this.#open.set(answer, made);
    return made;
  }

  async #begin(): Promise<Visit> {
    const { browser } = await (this.#browser ??= this.#start());
    const { sites, language } = this.#options;
    const context = await browser.newContext({
      acceptDownloads: false,
      serviceWorkers: "block",
      locale: language,
    });
    return new Visit(context, sites);
  }

  async #start(): Promise<{ browser: Browser; gate: Gate }> {
    const { sites, program } = this.#options;
    const gate = new Gate(sites);
    const proxy = { server: await gate.listen(), bypass: "<-loopback>" };
    // Chrome has walls of its own, which it can't put up for the user root.
    const chromiumSandbox = process.getuid?.() !== 0;
    const args = ["--force-webrtc-ip-handling-policy=disable_non_proxied_udp", "--disable-quic"];
    const how = { proxy, args, chromiumSandbox };
    try {
      const mine = program ?? CHROMIUM.find((file) => existsSync(file));
      const browser = await (mine
        ? chromium.launch({ ...how, executablePath: mine })
        : chromium.launch({ ...how, channel: "chrome" }).catch(() => chromium.launch(how)));
      browser.on("disconnected", () => {
        gate.close();
        this.#browser = undefined;
        this.#open.clear();
        this.#known.clear();
      });
      return { browser, gate };
    } catch (error) {
      gate.close();
      this.#browser = undefined;
      const { message } = error as Error;
      const help = /No usable sandbox/.test(message) ? NO_WALLS : NO_CHROME;
      throw new Error(`No browser started (${message.split("\n")[0]}). ${help}`, { cause: error });
    }
  }

  async #close(answer: string): Promise<void> {
    const place = this.#open.get(answer);
    if (!place) return;
    clearTimeout(place.closing);
    this.#open.delete(answer);
    this.#known.delete(answer);
    await place.visit.then((visit) => visit.close()).catch(() => {});
    if (this.#open.size > 0) return;
    const started = this.#browser;
    this.#browser = undefined;
    await started?.then(({ browser }) => browser.close()).catch(() => {});
  }
}
