import * as kit from "es-toolkit";

/**
 * Does something and says in the log how long it took, also when it failed. It gives what the work gives.
 * @example await measure("prices", () => fetchJson("https://example.com/prices"))
 */
export async function measure<T>(name: string, work: () => T): Promise<Awaited<T>> {
  const began = performance.now();
  const say = (how: string) =>
    console.log(`${name} ${how} ${Math.round(performance.now() - began)} ms`);
  try {
    const given = await work();
    say("took");
    return given;
  } catch (error) {
    say("failed after");
    throw error;
  }
}

/**
 * Waits so many milliseconds.
 * @example await sleep(1) // undefined
 */
export const sleep = (ms: number): Promise<void> => kit.delay(ms);

/** How often, and how long it waits before the second time: twice as long each time after. */
export interface RetryOptions {
  /** With the first one. Left out: 3. */
  times?: number;
  /** In milliseconds. Left out: 200. */
  wait?: number;
  /** Which failures are worth another try. Left out: all. */
  when?: (error: unknown) => boolean;
}

/**
 * Tries again when it fails.
 * @example await retry(async () => "here", { times: 3 }) // "here"
 */
export async function retry<T>(
  work: (time: number) => Promise<T>,
  { times = 3, wait = 200, when = () => true }: RetryOptions = {},
): Promise<T> {
  for (let time = 1; ; time++)
    try {
      return await work(time);
    } catch (error) {
      if (time >= times || !when(error)) throw error;
      await sleep(wait * 2 ** (time - 1));
    }
}

/**
 * Does something for each, so many at once. The results come in the order of the list.
 * @example await mapLimit([1, 2, 3], 2, async (one) => one * 2) // [2, 4, 6]
 */
export async function mapLimit<T, R>(
  list: readonly T[],
  many: number,
  work: (one: T, at: number) => Promise<R>,
): Promise<R[]> {
  const done: R[] = [];
  const rest = list.entries();
  const hand = async () => {
    for (const [at, one] of rest) done[at] = await work(one, at);
  };
  await Promise.all(Array.from({ length: Math.min(many, list.length) }, hand));
  return done;
}

/** How long it is remembered, and how many at most. */
export interface MemoizeOptions {
  /** In milliseconds. Left out: as long as the program runs. */
  ttl?: number;
  /** The oldest goes when there are more. Left out: 1000. */
  most?: number;
}

/**
 * Remembers what a function gave for the same input. A failure is not remembered. Each server remembers by itself.
 * @example memoize((name: string) => name.length, { ttl: 60_000 })("Ada") // 3
 */
export function memoize<A extends readonly unknown[], R>(
  work: (...given: A) => R,
  { ttl = Infinity, most = 1000 }: MemoizeOptions = {},
): (...given: A) => R {
  const known = new Map<string, { until: number; result: R }>();
  return (...given) => {
    const key = JSON.stringify(given);
    const old = known.get(key);
    if (old && old.until > Date.now()) return old.result;
    const result = work(...given);
    known.delete(key);
    known.set(key, { until: Date.now() + ttl, result });
    if (known.size > most) known.delete(known.keys().next().value!);
    if (result instanceof Promise) result.catch(() => known.delete(key));
    return result;
  };
}

/**
 * Waits until nobody has called it for so long, and then does it once.
 * @example debounce(() => {}, 300)() // undefined
 */
export const debounce = <A extends unknown[]>(
  work: (...given: A) => void,
  ms: number,
): ((...given: A) => void) & { cancel: () => void } => kit.debounce(work, ms);

/**
 * An address with what stands behind its `?`. What is missing stays away, and a list is there several times.
 * @example withQuery("/find", { q: "red tea", page: 2, sort: undefined }) // "/find?q=red+tea&page=2"
 */
export function withQuery(
  address: string,
  values: Readonly<
    Record<string, string | number | boolean | readonly string[] | null | undefined>
  >,
): string {
  const [rest = "", mark] = address.split("#");
  const [path = "", old] = rest.split("?");
  const all = new URLSearchParams(old);
  for (const [name, value] of Object.entries(values)) {
    all.delete(name);
    for (const one of [value ?? []].flat()) all.append(name, String(one));
  }
  return path + (all.size > 0 ? `?${all}` : "") + (mark === undefined ? "" : `#${mark}`);
}

/** What `fetch` takes, and two things more. */
export interface FetchJsonOptions extends RequestInit {
  /** In milliseconds. Left out: 10,000. */
  timeout?: number;
  /** Sent as JSON, with POST unless you say otherwise. */
  json?: unknown;
}

/**
 * Asks another service and gives its answer. One that isn't good is an error that says which and why.
 * @example fetchJson<{ name: string }>("https://api.example/people/7", { timeout: 5000 })
 */
export async function fetchJson<T = unknown>(
  address: string | URL,
  { timeout = 10_000, json, headers: given, ...options }: FetchJsonOptions = {},
): Promise<T> {
  const headers = new Headers(given);
  if (!headers.has("accept")) headers.set("accept", "application/json");
  if (json !== undefined) headers.set("content-type", "application/json");
  const limit = AbortSignal.timeout(timeout);
  const answer = await fetch(address, {
    ...(json !== undefined && { method: "POST", body: JSON.stringify(json) }),
    ...options,
    headers,
    signal: options.signal ? AbortSignal.any([options.signal, limit]) : limit,
  });
  if (answer.ok) return answer.status === 204 ? (undefined as T) : ((await answer.json()) as T);
  const { host, pathname } = new URL(answer.url || address);
  const said = (await answer.text()).slice(0, 300);
  throw Object.assign(new Error(`${host}${pathname} answered ${answer.status}: ${said}`), {
    status: answer.status,
  });
}

/**
 * Gives somebody a text as a file, in the browser.
 * @example downloadText("guests.csv", "name,seat")
 */
export const downloadText = (name: string, text: string, type = "text/plain"): void =>
  downloadFile(name, new Blob([text], { type: `${type};charset=utf-8` }));

/**
 * Gives somebody a file that the page made, such as a drawing, in the browser.
 * @example downloadFile("plan.png", picture)
 */
export function downloadFile(name: string, file: Blob): void {
  const address = URL.createObjectURL(file);
  Object.assign(document.createElement("a"), { href: address, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(address), 60_000);
}
