import { ask } from "sawhorse/react";
import { applyAwarenessUpdate, Awareness, encodeAwarenessUpdate } from "y-protocols/awareness";
import * as Y from "yjs";
import { bytesOf, outside, textOf, type Change } from "./merge.ts";

/** Which text: a field of a record. */
export interface Place {
  of: string;
  record: string;
  field: string;
}
/** How it stands with what one wrote. `lost`: the server doesn't answer, and what one writes waits here. */
export type Standing = "opening" | "saving" | "saved" | "lost";
interface Said {
  base: Change | null;
  words: string;
  now: string;
  last: number;
  steps: { n: number; change: Change }[];
}
type News = { n: number; change?: Change } | { here: Change } | null;
interface Told {
  standing: (now: Standing) => void;
  /** It can't go on: one may not write here any more, for example. */
  trouble: (why: string) => void;
}

/** What is typed within this time goes out together, in milliseconds. */
const TOGETHER = 250;
const AGAIN = 2000;
/** What came from the server, and needn't go back there. */
const THEIRS = "theirs";

const inAddress = (place: Place) => new URLSearchParams({ ...place }).toString();

interface Ways {
  standing: Told["standing"];
  failed: (error: Error) => void;
}
/** What goes out: collected for a moment, and kept here when the server doesn't answer. */
function outgoing(place: Place, { standing, failed }: Ways) {
  let waiting: Uint8Array[] = [];
  let [isSending, isOver] = [false, false];
  let soon: ReturnType<typeof setTimeout> | undefined;
  const later = (wait: number) => void (soon ??= setTimeout(send, wait));
  async function send(): Promise<void> {
    soon = undefined;
    if (isSending || waiting.length === 0) return;
    isSending = true;
    const mine = waiting;
    waiting = [];
    try {
      await ask("/api/editor/write", { ...place, change: textOf(Y.mergeUpdates(mine)) });
      isSending = false;
      if (waiting.length > 0) later(0);
      else standing("saved");
    } catch (error) {
      isSending = false;
      waiting = [...mine, ...waiting];
      failed(error as Error);
      if (!isOver) later(AGAIN);
    }
  }
  return {
    add(change: Uint8Array) {
      waiting.push(change);
      standing("saving");
      later(TOGETHER);
    },
    /** What didn't go out yet. It is the caller's now. */
    rest(): { change?: Change } {
      const all = waiting;
      waiting = [];
      return all.length > 0 ? { change: textOf(Y.mergeUpdates(all)) } : {};
    },
    stop() {
      isOver = true;
      clearTimeout(soon);
    },
  };
}

/** What comes in: all of it at first, then each change as it is made. */
function incoming(place: Place, { doc, awareness }: Own, { standing, failed }: Ways) {
  let known = 0;
  let [isOpen, isLooking, isOver] = [false, false, false];
  const take = (change: Change) => Y.applyUpdate(doc, bytesOf(change), THEIRS);

  /** When the record says something the text doesn't know, a form or an agent wrote it: that comes in too. */
  async function bring(): Promise<void> {
    const { base, steps, last, words, now } = await ask<Said>(
      `/api/editor/text?${inAddress(place)}`,
    );
    for (const one of [base, ...steps.map(({ change }) => change)]) if (one) take(one);
    known = Math.max(known, last);
    if (now === words) return;
    const change = outside(base ?? undefined, now);
    await ask("/api/editor/take", { ...place, change, words: now, before: words });
    if (!isOpen) await bring();
  }
  async function look(): Promise<void> {
    if (isLooking || isOver) return;
    isLooking = true;
    try {
      await bring();
      if (!isOpen) standing("saved");
      isOpen = true;
    } catch (error) {
      failed(error as Error);
    } finally {
      isLooking = false;
    }
  }
  return {
    hear(news: News): void {
      if (news === null) return void look();
      if ("here" in news) return applyAwarenessUpdate(awareness, bytesOf(news.here), THEIRS);
      if (news.n <= known) return;
      if (news.n > known + 1 || !news.change) return void look();
      known = news.n;
      take(news.change);
    },
    stop: () => void (isOver = true),
  };
}

/** The line on which the server tells what others do. */
function lineFor(place: Place, hear: (news: News) => void) {
  let line: EventSource | undefined;
  let again: ReturnType<typeof setTimeout> | undefined;
  const open = () => {
    line = new EventSource(`/api/editor/live?${inAddress(place)}`);
    line.addEventListener("message", ({ data }) => hear(JSON.parse(data)));
    // A browser opens a broken line again by itself, but not one that was refused.
    line.addEventListener("error", () => {
      if (line?.readyState === EventSource.CLOSED) again = setTimeout(open, AGAIN);
    });
  };
  const close = () => {
    clearTimeout(again);
    line?.close();
  };
  open();
  return { open, close };
}

interface Own {
  doc: Y.Doc;
  awareness: Awareness;
}
/** One's own copy of a shared text, and what keeps it the same as everybody else's. */
export function join(place: Place, { standing, trouble }: Told): Own & { close: () => void } {
  const doc = new Y.Doc();
  const own = { doc, awareness: new Awareness(doc) };
  let isOver = false;
  /** A server that answered with a reason won't say yes the next time. */
  const failed = (error: Error) => {
    if (isOver) return;
    if (error.name !== "AskError") return standing("lost");
    end();
    trouble(error.message);
  };
  const going = outgoing(place, { standing, failed });
  const coming = incoming(place, own, { standing, failed });
  doc.on("update", (change: Uint8Array, from: unknown) => {
    if (from !== THEIRS && !isOver) going.add(change);
  });
  const stopSaying = sayWhere(own.awareness, place);
  const line = lineFor(place, coming.hear);
  /** The page is left: what is still here goes out, and the record is changed at once. */
  const leave = () => {
    post("write", { ...place, ...going.rest(), leaving: true });
    own.awareness.setLocalState(null);
    post("here", { ...place, change: whereIn(own.awareness) });
    line.close();
  };
  const back = ({ persisted }: PageTransitionEvent) => {
    if (!persisted || isOver) return;
    own.awareness.setLocalState({});
    line.open();
  };
  function end(): void {
    isOver = true;
    for (const one of [going, coming]) one.stop();
    stopSaying();
    line.close();
    removeEventListener("pagehide", leave);
    removeEventListener("pageshow", back);
  }
  addEventListener("pagehide", leave);
  addEventListener("pageshow", back);
  const close = () => {
    if (isOver) return;
    leave();
    end();
  };
  return { ...own, close };
}

/** Tells the others where one is, a few times a second at most, and once more when somebody new comes. */
function sayWhere(awareness: Awareness, place: Place): () => void {
  let soon: ReturnType<typeof setTimeout> | undefined;
  const say = () => {
    soon = undefined;
    void ask("/api/editor/here", { ...place, change: whereIn(awareness) }).catch(() => {});
  };
  awareness.on("update", ({ added }: { added: number[] }, from: unknown) => {
    if (from !== THEIRS || added.length > 0) soon ??= setTimeout(say, TOGETHER);
  });
  return () => {
    awareness.destroy();
    clearTimeout(soon);
  };
}
const whereIn = (awareness: Awareness): Change =>
  textOf(encodeAwarenessUpdate(awareness, [awareness.clientID]));
/** Arrives also when the page is gone by then. */
const post = (what: string, said: object) =>
  navigator.sendBeacon(
    `/api/editor/${what}`,
    new Blob([JSON.stringify(said)], { type: "application/json" }),
  );
