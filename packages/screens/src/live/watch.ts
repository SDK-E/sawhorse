import { useContext, useEffect, useState } from "react";
import { VisitContext, type Drawn } from "../visit.ts";
import { ask, AskError, asking, isNothing, listen } from "./client.ts";

/** How long a page rests between two answers while changes keep coming, in milliseconds: briefly at first, so that one's own next press is seen at once. */
const [BRIEFLY, AT_MOST] = [125, 1000];

/** Does something now. What is asked for while it is busy or rests is done once, afterwards. */
export function inTurns(work: () => Promise<void>): { now: () => void; stop: () => void } {
  let [busy, again, rest] = [false, false, BRIEFLY];
  let next: ReturnType<typeof setTimeout> | undefined;
  let here = true;
  const now = () => {
    if (busy) return void (again = true);
    busy = true;
    void work().finally(() => {
      if (here) next = setTimeout(rested, rest);
    });
  };
  const rested = () => {
    rest = again ? Math.min(rest * 2, AT_MOST) : BRIEFLY;
    const isAsked = again;
    [busy, again] = [false, false];
    if (isAsked) now();
  };
  const stop = () => {
    here = false;
    clearTimeout(next);
  };
  return { now, stop };
}

/** Asks an address, and again when a record of these models is changed. A refusal is null. When the network breaks, the answer before stays. */
export function renew<T>(
  path: string,
  again: readonly string[],
  now: boolean,
  keep: (said: T | null) => void,
  since?: number,
): () => void {
  let here = true;
  let [isKnown, wait] = [!now, 2000];
  let later: ReturnType<typeof setTimeout> | undefined;
  const load = inTurns(() =>
    ask<T>(path)
      .then((said) => here && keep(said))
      .then(
        () => void (isKnown = true),
        (error: unknown) => {
          if (!here) return;
          if (!(error instanceof AskError) || !isNothing(error.status)) {
            // Nothing to show yet: it asks again by itself, less and less often.
            if (!isKnown) later = setTimeout(load.now, wait);
            wait = Math.min(wait * 2, 60_000);
            return;
          }
          if (error.status === 400) console.error(`useAsk("${path}"): ${error.message}`);
          keep(null);
        },
      ),
  );
  if (now) load.now();
  const stops = again.map((name) => watch(name, load.now, since));
  return () => {
    here = false;
    clearTimeout(later);
    load.stop();
    for (const stop of stops) stop();
  };
}

/** What an address of the server answers, for a page. Undefined: not here yet. Null: there is nothing, or not for them. An empty one asks for nothing, such as while nobody is chosen yet. `again` names the models it is made from: when somebody changes one of their records, it is asked for again. */
export function useAsk<T>(
  path: string,
  { again = [] }: { again?: readonly { name: string }[] } = {},
): T | null | undefined {
  const { known, drawn } = useContext(VisitContext);
  const first = path ? (known(path) as T | null | undefined) : undefined;
  const [said, setSaid] = useState(first);
  const names = again.map(({ name }) => name).join(",");
  useEffect(() => {
    if (!path) return setSaid(undefined);
    const all = names ? names.split(",") : [];
    const holds = all.length > 0 ? isStill(all, drawn) : isYoung(drawn);
    return renew(path, all, first === undefined || !holds, setSaid, drawn?.at);
  }, [path, names]);
  return said;
}

/** So long what came with a page is as good as new, in milliseconds. */
const YOUNG = 5000;
const met = new WeakMap<Drawn, number>();
/** Whether the page was opened just now. A part of it that is opened later asks anew. */
function isYoung(drawn?: Drawn): boolean {
  if (!drawn) return false;
  if (!met.has(drawn)) met.set(drawn, performance.now());
  return performance.now() - met.get(drawn)! < YOUNG;
}

interface Watched {
  all: Set<() => void>;
  /** The oldest moment from which a part of the page has its records, by the clock of the server. 0: not known. */
  since: number;
}
const watched = new Map<string, Watched>();
/** What the open line tells of: nothing while it is broken. */
let heard: readonly string[] = [];
/** When it told of each model for the last time, by `performance.now()`. */
const news = new Map<string, number>();
let close: (() => void) | undefined;
let soon: ReturnType<typeof setTimeout> | undefined;

/** Whether what the page brought of these models is still right, or the line will say that it isn't: one that opens begins with what changed. */
export const isStill = (names: readonly string[], drawn?: Drawn): boolean =>
  close === undefined ||
  (drawn !== undefined &&
    names.every((one) => !heard.includes(one) || (news.get(one) ?? -1) < drawn.asked));

/** One line to the server for all the lists of a page. `since`: when the page was drawn that brought what is shown. */
export function watch(name: string, changed: () => void, since = 0): () => void {
  const it = watched.get(name) ?? { all: new Set(), since };
  if (it.all.size === 0) reopen();
  it.since = Math.min(it.since, since);
  it.all.add(changed);
  watched.set(name, it);
  return () => {
    it.all.delete(changed);
    if (it.all.size > 0 || watched.get(name) !== it) return;
    watched.delete(name);
    reopen();
  };
}

function reopen(): void {
  clearTimeout(soon);
  soon = setTimeout(() => {
    const names = [...watched.keys()];
    let before = close;
    close = undefined;
    if (names.length === 0) return before?.();
    const hear = (name: string | null) => {
      // The first word, also after a broken line, is null: look at everything again. When the server
      // knows since when, it is empty, and the names of what changed follow.
      // The line before stays until then, so what it told of is fresh.
      const fresh = before ? heard : [];
      before = before?.() as undefined;
      heard = names;
      asking.clear();
      const isNews = (one: string) => name === one || (name === null && !fresh.includes(one));
      const told = [...watched].filter(([one]) => isNews(one));
      for (const [one] of told) news.set(one, performance.now());
      // What is made from several models is asked for once.
      for (const changed of new Set(told.flatMap(([, { all }]) => [...all]))) changed();
    };
    const unheard = names.filter((one) => !heard.includes(one));
    const since = Math.min(...unheard.map((one) => watched.get(one)!.since));
    const from = since > 0 && since < Infinity ? `&since=${since}` : "";
    const stop = listen(`/api/live?of=${names.join(",")}${from}`, hear, () => (heard = []));
    close = () => {
      stop();
      before?.();
    };
  }, 20);
}
