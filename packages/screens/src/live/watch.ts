import { useContext, useEffect, useState } from "react";
import { VisitContext } from "../visit.ts";
import { ask, asking, listen } from "./client.ts";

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

/** Asks an address, and again when a record of these models is changed. An answer that fails leaves the one before. */
export function renew<T>(
  path: string,
  again: readonly string[],
  isKnown: boolean,
  keep: (said: T) => void,
): () => void {
  let here = true;
  const load = inTurns(() =>
    ask<T>(path)
      .then((said) => here && keep(said))
      .then(
        () => {},
        () => {},
      ),
  );
  // A line that isn't open yet begins with "look again".
  if (!isKnown || again.length === 0 || isOpen()) load.now();
  const stops = again.map((name) => watch(name, load.now));
  return () => {
    here = false;
    load.stop();
    for (const stop of stops) stop();
  };
}

/** What an address of the server answers, for a page: undefined until it is known, or when it was refused. An empty one asks for nothing, such as while nobody is chosen yet. `again` names the models it is made from: when somebody changes one of their records, it is asked for again. */
export function useAsk<T>(
  path: string,
  { again = [] }: { again?: readonly { name: string }[] } = {},
): T | undefined {
  const { known } = useContext(VisitContext);
  const first = path ? (known(path) as T | undefined) : undefined;
  const [said, setSaid] = useState(first);
  const names = again.map(({ name }) => name).join(",");
  useEffect(() => {
    if (!path) return setSaid(undefined);
    return renew(path, names ? names.split(",") : [], first !== undefined, setSaid);
  }, [path, names]);
  return said;
}

const watched = new Map<string, Set<() => void>>();
/** What the open line tells of: nothing while it is broken. */
let heard: readonly string[] = [];
let close: (() => void) | undefined;
let soon: ReturnType<typeof setTimeout> | undefined;

/** True while a line to the server is there. */
export const isOpen = (): boolean => close !== undefined;

/** One line to the server for all the lists of a page. */
export function watch(name: string, changed: () => void): () => void {
  const all = watched.get(name) ?? new Set();
  if (all.size === 0) reopen();
  watched.set(name, all.add(changed));
  return () => {
    all.delete(changed);
    if (all.size > 0) return;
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
      // The first word, also after a broken line, is null: look at everything again.
      // The line before stays until then, so what it told of is fresh.
      const fresh = before ? heard : [];
      before = before?.() as undefined;
      heard = names;
      asking.clear();
      const isNews = (one: string) => name === one || (name === null && !fresh.includes(one));
      const told = [...watched].filter(([one]) => isNews(one)).flatMap(([, all]) => [...all]);
      // What is made from several models is asked for once.
      for (const changed of new Set(told)) changed();
    };
    const stop = listen(`/api/live?of=${names.join(",")}`, hear, () => (heard = []));
    close = () => {
      stop();
      before?.();
    };
  }, 20);
}
