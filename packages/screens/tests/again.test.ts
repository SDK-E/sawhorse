import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { follow } from "../src/live/list.ts";
import { inTurns, isStill, renew } from "../src/live/watch.ts";

/** The browser's line to the server: what it tells is said by the test. */
class Line extends EventTarget {
  static readonly CLOSED = 2;
  static last: Line;
  static opened: string[] = [];
  readyState = 1;
  close = vi.fn();
  constructor(path: string) {
    super();
    Line.last = this;
    Line.opened.push(path);
  }
  say(word: string | null) {
    this.dispatchEvent(new MessageEvent("message", { data: JSON.stringify(word) }));
  }
}
let open = 3;
let isBroken = false;
let asked = 0;
beforeEach(() => {
  [open, isBroken, asked, Line.opened] = [3, false, 0, []];
  vi.useFakeTimers();
  vi.stubGlobal("document", { documentElement: { lang: "en" } });
  vi.stubGlobal("EventSource", Line);
  vi.stubGlobal("addEventListener", () => {});
  vi.stubGlobal("fetch", async () => {
    asked += 1;
    return isBroken ? new Response("{}", { status: 500 }) : Response.json({ open });
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test("an answer of the server is new as soon as somebody changes what it is made from", async () => {
  const shown: unknown[] = [];
  const stop = renew("/api/numbers", ["invoice", "payment"], false, (said) => shown.push(said));
  await vi.advanceTimersByTimeAsync(20);
  expect(Line.opened).toEqual(["/api/live?of=invoice,payment"]);
  expect(asked).toBe(0); // it came with the page
  Line.last.say(null);
  await vi.advanceTimersByTimeAsync(2000);
  open = 4;
  Line.last.say("payment");
  await vi.advanceTimersByTimeAsync(1);
  expect(shown).toEqual([{ open: 3 }, { open: 4 }]);

  isBroken = true;
  await vi.advanceTimersByTimeAsync(2000);
  Line.last.say("invoice");
  await vi.advanceTimersByTimeAsync(2000);
  expect([asked, shown.length]).toEqual([3, 2]); // the answer before stays

  stop();
  isBroken = false;
  await vi.advanceTimersByTimeAsync(20);
  expect(Line.last.close).toHaveBeenCalled();
});

test("without models it is asked for once, and opens no line", async () => {
  const shown: unknown[] = [];
  const stop = renew("/api/numbers", [], true, (said) => shown.push(said));
  await vi.advanceTimersByTimeAsync(5000);
  expect([shown, Line.opened]).toEqual([[{ open: 3 }], []]);
  stop();
});

test("a storm of changes is asked about once a second, and a last time when it is over", async () => {
  const times: number[] = [];
  const start = Date.now();
  const load = inTurns(async () => void times.push(Date.now() - start));
  load.now();
  await vi.advanceTimersByTimeAsync(130);
  load.now();
  // One's own second press is seen at once, when there was a pause before it.
  expect(times).toEqual([0, 130]);
  for (let n = 0; n < 1000; n += 1) {
    load.now();
    await vi.advanceTimersByTimeAsync(10);
  }
  const inStorm = times.length - 2;
  expect(inStorm).toBeGreaterThanOrEqual(9);
  expect(inStorm).toBeLessThanOrEqual(13);
  await vi.advanceTimersByTimeAsync(3000);
  expect(times.length).toBe(inStorm + 3);

  load.now();
  load.now();
  load.stop();
  const before = times.length;
  await vi.advanceTimersByTimeAsync(3000);
  expect(times.length).toBe(before);
});

test("a page asks for nothing that it brought, until somebody changes it", async () => {
  const drawn = { at: 1000, asked: performance.now(), from: { "/list": "order,garden" } };
  const list = { at: () => "/list", size: 100, wanted: 100, before: 0, isThere: true, drawn };
  const stops = [follow("order", list, () => {})];
  await vi.advanceTimersByTimeAsync(20);
  expect(Line.opened).toEqual(["/api/live?of=order,garden&since=1000"]);
  Line.last.say(""); // the server knows since when
  await vi.advanceTimersByTimeAsync(2000);
  expect(asked).toBe(0);
  Line.last.say("garden");
  await vi.advanceTimersByTimeAsync(2000);
  expect(asked).toBe(1);

  // The next page was asked for after that. It opens a line only for what is new on it.
  const next = { at: 9000, asked: performance.now(), from: {} };
  expect([isStill(["garden"], drawn), isStill(["garden"], next)]).toEqual([false, true]);
  stops.push(follow("order", { ...list, drawn: next }, () => {}));
  stops.push(follow("note", { ...list, drawn: next }, () => {}));
  await vi.advanceTimersByTimeAsync(20);
  expect(Line.opened.at(-1)).toBe("/api/live?of=order,garden,note&since=9000");
  Line.last.say("");
  await vi.advanceTimersByTimeAsync(2000);
  expect(asked).toBe(1);

  // After a broken line nobody knows how old the rest is.
  Line.last.dispatchEvent(new Event("error"));
  stops.push(follow("letter", { ...list, drawn: undefined }, () => {}));
  await vi.advanceTimersByTimeAsync(20);
  expect(Line.opened.at(-1)).toBe("/api/live?of=order,garden,note,letter");
  Line.last.say(null);
  await vi.advanceTimersByTimeAsync(2000);
  expect(asked).toBe(4); // letter by itself, then all at once, and letter once more
  for (const stop of stops) stop();
  await vi.advanceTimersByTimeAsync(20);
});

test("a refusal is null, and while nothing has come yet a broken network is asked again by itself", async () => {
  let status = 500;
  vi.stubGlobal("fetch", async () => {
    asked += 1;
    return status === 200 ? Response.json({ open }) : new Response("{}", { status });
  });
  const shown: unknown[] = [];
  const stop = renew("/api/numbers", [], true, (said) => shown.push(said));
  await vi.advanceTimersByTimeAsync(1900);
  expect([asked, shown]).toEqual([1, []]);
  await vi.advanceTimersByTimeAsync(200);
  expect(asked).toBe(2);
  status = 404;
  await vi.advanceTimersByTimeAsync(4100);
  expect([asked, shown]).toEqual([3, [null]]);
  await vi.advanceTimersByTimeAsync(600_000);
  expect(asked).toBe(3); // it isn't there, and asking again doesn't bring it
  stop();
});
