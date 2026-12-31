// oxlint-disable max-lines-per-function -- one invented service, told in one piece
import { createHash, randomUUID } from "node:crypto";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";

const textOf = async (request: IncomingMessage) => {
  let all = "";
  for await (const some of request) all += some;
  return all;
};

/** An invented service: a calendar with accounts, keys that run out and moods. */
export async function standIn() {
  const codes = new Map<string, { account: string; challenge: string }>();
  const access = new Map<string, string>();
  const refresh = new Map<string, string>();
  const notes: { account: string; text: string }[] = [];
  const done = new Map<string, string>();
  const it = {
    url: "",
    notes,
    /** Every question it got: "GET /api/me". */
    asked: [] as string[],
    renewed: 0,
    seconds: 3600,
    /** What it says next instead of an answer. "cut" hangs up after it did the work. */
    moods: [] as (number | "cut" | { status: number; after: string })[],
    /** Somebody says yes in the browser: gives the address they come back to. */
    yes(way: string, account: string) {
      const { searchParams: said } = new URL(way);
      const code = randomUUID();
      codes.set(code, { account, challenge: said.get("code_challenge")! });
      return `${said.get("redirect_uri")}?${new URLSearchParams({ code, state: said.get("state")! })}`;
    },
    runOut: () => access.clear(),
    takeBack: () => (access.clear(), refresh.clear()),
    keys: () => [...access.keys(), ...refresh.keys()],
    close: () => server.close(),
  };
  const give = (account: string) => {
    const [one, two] = [`acc-${randomUUID()}`, `ref-${randomUUID()}`];
    access.set(one, account);
    refresh.set(two, account);
    return { access_token: one, refresh_token: two, expires_in: it.seconds, token_type: "Bearer" };
  };
  const tokens = (form: URLSearchParams): object => {
    const bad = { error: "invalid_grant" };
    if (form.get("client_secret") !== "ours") return { error: "invalid_client" };
    if (form.get("grant_type") === "refresh_token") {
      const old = form.get("refresh_token")!;
      const account = refresh.get(old);
      it.renewed++;
      // Good only once.
      return refresh.delete(old) ? give(account!) : bad;
    }
    const code = codes.get(form.get("code")!);
    const proof = createHash("sha256").update(form.get("code_verifier")!).digest("base64url");
    return codes.delete(form.get("code")!) && code!.challenge === proof ? give(code!.account) : bad;
  };
  type Say = (status: number, what: unknown, more?: object) => void;
  const answer = (
    account: string,
    { url = "", method, headers }: IncomingMessage,
    body: string,
  ) => {
    if (url === "/elsewhere") return [302, {}, { location: "https://evil.example/" }];
    if (url.endsWith("/me")) return [200, { id: `n-${account}`, name: `${account} at Calendar` }];
    if (method === "GET") return [200, notes.filter((one) => one.account === account)];
    const once = String(headers["idempotency-key"] ?? randomUUID());
    if (!done.has(once)) notes.push({ account, text: JSON.parse(body).text });
    done.set(once, body);
    return [201, { made: notes.length }];
  };
  const inAMood = (request: IncomingMessage, body: string, say: Say) => {
    const key = request.headers.authorization?.slice(7) ?? String(request.headers["x-key"] ?? "");
    const account = key === "plain" ? "Plain" : access.get(key);
    const mood = it.moods.shift();
    if (typeof mood === "number") return say(mood, { mood, key });
    if (typeof mood === "object") return say(mood.status, {}, { "retry-after": mood.after });
    if (!account) return say(401, { error: `unknown: ${key}` });
    const said = answer(account, request, body) as Parameters<Say>;
    return mood === "cut" ? request.socket.destroy() : say(...said);
  };
  const server = createServer(async (request, response) => {
    const body = await textOf(request);
    const say: Say = (status, what, more = {}) =>
      response
        .writeHead(status, { "content-type": "application/json", ...more })
        .end(JSON.stringify(what));
    // In a browser there is one person, and they always say yes.
    if (request.url?.startsWith("/authorize"))
      return say(303, {}, { location: it.yes(`${it.url}${request.url}`, "Ana") });
    if (request.url === "/token") {
      const got = tokens(new URLSearchParams(body));
      return say("error" in got ? 400 : 200, got);
    }
    it.asked.push(`${request.method} ${request.url}`);
    inAMood(request, body, say);
  });
  await new Promise<void>((ready) => void server.listen(0, ready));
  it.url = `http://localhost:${(server.address() as AddressInfo).port}`;
  return it;
}
