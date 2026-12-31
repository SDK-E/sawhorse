import { setTimeout as pause } from "node:timers/promises";
import { SawhorseError, type Context } from "sawhorse";
import { home } from "./home.ts";
import { linkOf, note, type Keys, type Link } from "./keep.ts";
import { renew } from "./sign-in.ts";
import type { Question, Service } from "./service.ts";

/** One question to a service. */
export interface Asked {
  question: Question;
  input?: object;
  /** The same each time this is tried. */
  key?: string;
  signal?: AbortSignal;
}
const TRIES = 3;
/** Longer than this nobody waits: the call fails, and says when to come back. */
const PATIENCE = 10_000;
const ANSWER = 30_000;

/** What can go wrong with a service: `integrations.down`. */
export const fail = (what: string, message: string, status: number, details?: unknown): Error =>
  new SawhorseError(`integrations.${what}`, message, { status, details });

/** The address with what belongs in it, and what is left over. It stays below that of the service: the key goes along. */
function placed({ address, title }: Service, path: string, given: object): [URL, object] {
  const left = Object.fromEntries(Object.entries(given).filter(([, value]) => value !== undefined));
  const filled = path.replaceAll(/\/:(\w+)/g, (_, name: string) => {
    const value = String(left[name] ?? "");
    delete left[name];
    if (/^\.*$/.test(value)) throw new SawhorseError("invalid_input", `${name} is missing.`);
    return `/${encodeURIComponent(value)}`;
  });
  const base = new URL(address).href.replace(/\/$/, "");
  const url = new URL(base + filled);
  if (url.href.startsWith(`${base}/`)) return [url, left];
  throw new SawhorseError("invalid_input", `${path} leads away from ${title}.`);
}

const keyIn = ({ link }: Service, { access }: Keys): Record<string, string> =>
  "key" in link && link.send ? link.send(access) : { authorization: `Bearer ${access}` };

/** Sends it once. Where the answer may lead on to, it doesn't go. */
export async function send(service: Service, keys: Keys, asked: Asked): Promise<Response> {
  const { question, input = {}, key = "", signal } = asked;
  const [method, path] = question.split(" ") as [string, string];
  // Forms, files and lists go as they are.
  const plain = input.constructor === Object;
  const [url, left] = placed(service, path, plain ? input : {});
  const headers = new Headers({ accept: "application/json, */*;q=0.5", ...keyIn(service, keys) });
  if (service.once && key) headers.set(service.once, key);
  const ends = AbortSignal.any([AbortSignal.timeout(ANSWER), ...(signal ? [signal] : [])]);
  const how = { method, headers, redirect: "manual", signal: ends } as const;
  if (method === "GET") {
    for (const [name, value] of Object.entries(left)) url.searchParams.set(name, value);
    return fetch(url, how);
  }
  if (!plain && !Array.isArray(input)) return fetch(url, { ...how, body: input as FormData });
  headers.set("content-type", "application/json");
  return fetch(url, { ...how, body: JSON.stringify(plain ? left : input) });
}

/** It never got there, so nothing can have happened. */
const NEVER =
  /^(ECONNREFUSED|ENOTFOUND|EAI_AGAIN|EHOSTUNREACH|ENETUNREACH|UND_ERR_CONNECT_TIMEOUT)$/;
/** An answer, or how the way there broke. */
type Came = { status: number; answer?: Response; never?: boolean };
const sent = (...all: Parameters<typeof send>): Promise<Came> =>
  send(...all).then(
    (answer) => ({ status: answer.status, answer }),
    (error) => {
      if (SawhorseError.is(error)) throw error;
      return { status: 0, never: NEVER.test(error?.cause?.code) };
    },
  );

/** Asks as somebody who linked an account there. Whatever goes wrong only for a while is waited for. */
export async function ask(service: Service, owner: string, asked: Asked): Promise<unknown> {
  const twice = asked.question.startsWith("GET ") || service.once !== undefined;
  let link = await rested(service, owner);
  if (link.old) link = await renew(link);
  let known = true;
  for (let tries = 1; ; tries++) {
    const came = await sent(service, link.keys, asked);
    const { status, answer } = came;
    if (status === 401 && known) {
      known = false;
      link = await stillLinked(link);
    } else if (status === 429 || (status === 503 && answer!.headers.has("retry-after"))) {
      await restFor(link, answer!);
      link = await rested(service, owner, tries);
    } else if (answer && status < 500) return read(link, answer);
    else await waitFor(service, came, twice, tries);
  }
}

/** After "I don't know you": new keys, or the end of this link. */
async function stillLinked(link: Link): Promise<Link> {
  const { service, keys, owner } = link;
  if (keys.refresh) return renew(link);
  // One address may be closed to a key that is good everywhere else.
  const { account } = service;
  const me = account && (await sent(service, keys, { question: `GET ${account.get}` as Question }));
  if (me && me.status !== 401) return link;
  await lose(link);
  return linkOf(service, owner);
}

/** The keys go, and whoever linked it is told. */
export async function lose({ id, version, owner, service: { name, title } }: Link): Promise<void> {
  const { machine } = home();
  const text = "delete from integrations.key where link = $1 and version = $2 returning 1";
  // Linked again meanwhile, or somebody else has said it.
  if ((await machine.rows(text, [id, version])).length === 0) return;
  const trouble = "It was taken back there, or ran out.";
  const key = `${id} ${version}`;
  await machine.start(note, { service: name, owner, title, trouble }, { who: null, key });
}

/** The link, once the service wants to be asked again. All programs keep to it. */
async function rested(service: Service, owner: string, tries = 0): Promise<Link> {
  const link = await linkOf(service, owner);
  const seconds = Math.ceil(link.rest / 1000);
  if (link.rest > PATIENCE || tries >= TRIES)
    throw fail(
      "limit",
      `${service.title} wants no more questions now. Try again in ${seconds} seconds.`,
      429,
      { seconds },
    );
  await pause(link.rest);
  return link;
}
/** The service says for how long: seconds, or until a date. */
async function restFor({ id }: Link, { headers }: Response): Promise<void> {
  const said = headers.get("retry-after") ?? "1";
  const ms = Number(said) * 1000 || Date.parse(said) - Date.now() || 1000;
  const text =
    "update integrations.key set rest = now() + $2::float * interval '1 millisecond' where link = $1";
  await home().machine.rows(text, [id, Math.max(ms, 100)]);
}

/** It can't be reached: a moment later again, unless that would do it twice. */
async function waitFor({ title }: Service, { status, never }: Came, twice: boolean, tries: number) {
  const why = status ? `answers ${status}` : "can't be reached";
  if (!twice && !never)
    throw fail(
      "unsure",
      `${title} ${why}. Nobody knows whether it was done: look there before you try again.`,
      502,
    );
  if (tries >= TRIES) throw fail("down", `${title} ${why}. Try again later.`, 503);
  await pause(300 * 3 ** tries);
}

async function read({ service: { title }, keys }: Link, answer: Response): Promise<unknown> {
  const { status, ok, headers } = answer;
  const kind = headers.get("content-type") ?? "";
  if (!ok) {
    const text = (await answer.text()).slice(0, 2000);
    // Some repeat what they were sent.
    const words = Object.values(keys).reduce(
      (all: string, key) => (key ? all.replaceAll(key, "…") : all),
      text,
    );
    const to = headers.get("location") ?? undefined;
    throw fail("refused", `${title} says ${status}: ${words.slice(0, 300)}`, 422, { status, to });
  }
  if (status === 204) return null;
  if (/\bjson\b/.test(kind)) return answer.json();
  return kind.startsWith("text/") ? answer.text() : new Uint8Array(await answer.arrayBuffer());
}

const OTHERS = ["not_linked", "link_again", "limit", "down"].map((one) => `integrations.${one}`);
const counted = new WeakMap<Context, number>();
/** The first of these that works. The next one is tried only when the one before surely did nothing. */
export async function firstOf<T>(context: Context, ...all: (() => Promise<T>)[]): Promise<T> {
  const n = (counted.get(context) ?? 0) + 1;
  counted.set(context, n);
  for (const one of all.slice(0, -1)) {
    // Written down: after a crash the first one isn't asked again for what the second one did.
    const came = await context.step(`first ${n}, ${all.indexOf(one) + 1}`, () =>
      one().then(
        (value) => ({ value }),
        (error) => {
          if (SawhorseError.is(error) && OTHERS.includes(error.code)) return undefined;
          throw error;
        },
      ),
    );
    if (came) return came.value;
  }
  return all.at(-1)!();
}
