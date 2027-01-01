import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { inTurns, renew } from "../src/live/watch.ts";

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
  const stop = renew("/api/numbers", ["invoice", "payment"], true, (said) => shown.push(said));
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
  const stop = renew("/api/numbers", [], false, (said) => shown.push(said));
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
