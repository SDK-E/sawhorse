import { request as plainly } from "node:http";
import { request as safely } from "node:https";
import { useAgent } from "request-filtering-agent";
import { Webhook } from "standardwebhooks";

/** What goes to an address. */
export interface Letter {
  url: string;
  /** The same each time it is tried, so that they can tell that they have it already. */
  id: string;
  body: string;
  /** The newest first. While there is an older one, it signs too. */
  secrets: readonly string[];
}
/** What came back. `status` 0: nothing did, `trouble` says why. */
export interface Answer {
  status: number;
  trouble?: string;
  /** They ask for so many seconds of patience. */
  wait?: number;
}

/** A program on the same machine. Only while one builds, somebody may hear there. */
export const isHere = (url: string): boolean =>
  /^(localhost|127\.0\.0\.1|\[::1\])$/.test(URL.parse(url)?.hostname ?? "");

/** So long somebody has to answer. Who has more to do takes it in, answers, and does it then. */
const PATIENCE = 15_000;

/**
 * Hands a letter over, signed as standardwebhooks.com says. Never to an address inside the house,
 * also when a name only leads there, unless it is `open`; and nobody is sent on to another one.
 */
export function post({ url, id, body, secrets }: Letter, open: boolean): Promise<Answer> {
  const now = new Date();
  const headers = {
    "content-type": "application/json",
    "content-length": Buffer.byteLength(body),
    "user-agent": "Sawhorse-Webhooks",
    "webhook-id": id,
    "webhook-timestamp": Math.floor(now.getTime() / 1000),
    "webhook-signature": secrets.map((one) => new Webhook(one).sign(id, now, body)).join(" "),
  };
  return new Promise((done) => {
    const fail = (error: Error) => done({ status: 0, trouble: error.message });
    try {
      const to = new URL(url);
      const agent = useAgent(url, { allowPrivateIPAddress: open, allowMetaIPAddress: open });
      const signal = AbortSignal.timeout(PATIENCE);
      const way = to.protocol === "https:" ? safely : plainly;
      const asked = way(to, { method: "POST", headers, agent, signal }, (answer) => {
        // What they say beside it is nobody's business here, and may have no end.
        answer.destroy();
        done({ status: answer.statusCode ?? 0, ...patience(answer.headers["retry-after"]) });
      });
      asked.on("error", fail).end(body);
    } catch (error) {
      fail(error as Error);
    }
  });
}

/** In seconds, or a day and an hour. */
function patience(said: string | undefined): { wait?: number } {
  if (!said) return {};
  const wait = Number(said) || (Date.parse(said) - Date.now()) / 1000;
  return wait > 0 ? { wait } : {};
}
