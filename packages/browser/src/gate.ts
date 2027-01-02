import { lookup } from "node:dns/promises";
import { createServer, request, type IncomingMessage, type ServerResponse } from "node:http";
import { connect, isIP, type AddressInfo, type Socket } from "node:net";
import type { Duplex } from "node:stream";
import ipaddr from "ipaddr.js";

/** Whether an address is one of these sites: `example.com`, `*.example.com`, or with its door, `localhost:3000`. */
export function isOneOf(sites: readonly string[], address: string): boolean {
  if (!URL.canParse(address)) return false;
  const { host, hostname } = new URL(address);
  return sites.some((site) =>
    site.startsWith("*.") ? hostname.endsWith(site.slice(1)) : site === host || site === hostname,
  );
}

const isPublic = (ip: string): boolean => ipaddr.process(ip).range() === "unicast";

/**
 * The one way out of the browser. It leads to public addresses, and to the `sites` you named. The name is looked up here and the
 * connection goes to what was found, so that a name can't say one thing to the guard and another to the browser.
 */
export class Gate {
  readonly #sites: readonly string[];
  readonly #server = createServer((asked, answer) => void this.#pass(asked, answer));
  readonly #open = new Set<Duplex>();

  constructor(sites: readonly string[]) {
    this.#sites = sites;
    this.#server.on("connect", (asked, socket) => void this.#tunnel(asked, socket));
    this.#server.on("connection", (socket) => this.#watch(socket));
  }

  async listen(): Promise<string> {
    await new Promise<void>((ready) => this.#server.listen(0, "127.0.0.1", ready));
    this.#server.unref();
    return `http://127.0.0.1:${(this.#server.address() as AddressInfo).port}`;
  }

  close(): void {
    this.#server.close();
    for (const socket of this.#open) socket.destroy();
  }

  /** Where it may go, as a number. */
  async #find({ hostname, href }: URL): Promise<string> {
    const host = hostname.replace(/^\[|\]$/g, "");
    const found = isIP(host) ? [host] : (await lookup(host, { all: true })).map((it) => it.address);
    const good = isOneOf(this.#sites, href) ? found[0] : found.find(isPublic);
    if (!good) throw new Error(`${host} isn't a public address.`);
    return good;
  }

  #watch(socket: Duplex): void {
    this.#open.add(socket);
    socket.on("close", () => this.#open.delete(socket)).on("error", () => socket.destroy());
  }

  /** `https` and live lines. */
  async #tunnel({ url = "" }: IncomingMessage, inside: Duplex): Promise<void> {
    try {
      const to = new URL(`http://${url}`);
      const outside: Socket = connect(Number(to.port || 80), await this.#find(to));
      this.#watch(outside);
      outside.on("connect", () => {
        inside.write("HTTP/1.1 200 OK\r\n\r\n");
        outside.pipe(inside).pipe(outside);
      });
      outside.on("close", () => inside.destroy());
      inside.on("close", () => outside.destroy());
    } catch {
      inside.end("HTTP/1.1 403 Forbidden\r\n\r\n");
    }
  }

  async #pass(asked: IncomingMessage, answer: ServerResponse): Promise<void> {
    try {
      const to = new URL(asked.url ?? "");
      const { "proxy-connection": _, ...headers } = asked.headers;
      const host = await this.#find(to);
      const path = `${to.pathname}${to.search}`;
      const on = request(
        { host, port: to.port || 80, path, method: asked.method, headers },
        (given) => {
          answer.writeHead(given.statusCode ?? 502, given.headers);
          given.pipe(answer);
        },
      );
      on.on("error", () => answer.destroy());
      answer.on("close", () => on.destroy());
      asked.pipe(on);
    } catch {
      answer.writeHead(403).end("This address isn't a public one.");
    }
  }
}
