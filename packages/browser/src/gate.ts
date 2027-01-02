import { lookup } from "node:dns/promises";
import { createServer, request, type IncomingMessage, type ServerResponse } from "node:http";
import { connect, isIP, type AddressInfo, type LookupFunction, type Socket } from "node:net";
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

  /** Where it may go, as numbers, and the first that answers is taken: not every server has both kinds of address. */
  async #find({ hostname, href }: URL) {
    const host = hostname.replace(/^\[|\]$/g, "");
    const family = isIP(host);
    const found = family ? [{ address: host, family }] : await lookup(host, { all: true });
    const good = isOneOf(this.#sites, href) ? found : found.filter((it) => isPublic(it.address));
    if (good.length === 0) throw new Error(`${host} isn't a public address.`);
    const known: LookupFunction = (_, __, tell) => tell(null, good);
    return { host, lookup: known, autoSelectFamily: true };
  }

  #watch(socket: Duplex): void {
    this.#open.add(socket);
    socket.on("close", () => this.#open.delete(socket)).on("error", () => socket.destroy());
  }

  /** `https` and live lines. */
  async #tunnel({ url = "" }: IncomingMessage, inside: Duplex): Promise<void> {
    try {
      const to = new URL(`http://${url}`);
      const outside: Socket = connect({ port: Number(to.port || 80), ...(await this.#find(to)) });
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
      const { "proxy-connection": _, connection: __, ...headers } = asked.headers;
      const where = await this.#find(to);
      const path = `${to.pathname}${to.search}`;
      // A line of its own: one kept open may be closed by the server just as the next page is asked for.
      const on = request(
        { ...where, port: to.port || 80, path, method: asked.method, headers, agent: false },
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
