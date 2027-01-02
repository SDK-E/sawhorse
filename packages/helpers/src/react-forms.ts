import { useCallback, useEffect, useRef, useState } from "react";

/** How what somebody writes stands: kept, about to be, on its way, or refused. */
export type SaveState = "saved" | "waiting" | "saving" | "failed";
type Save<T> = (value: T) => unknown;

/** Keeps the newest of many values: one after the other, never an older one over a newer one. */
export function createSaver<T>(first: T, show: (state: SaveState, error?: Error) => void) {
  let saved = JSON.stringify(first);
  let latest = first;
  let save: Save<T> | undefined;
  let isGoing = false;
  let clock: ReturnType<typeof setTimeout> | undefined;
  const now = async (): Promise<void> => {
    clearTimeout(clock);
    const text = JSON.stringify(latest);
    if (!save || isGoing || text === saved) return;
    isGoing = true;
    show("saving");
    try {
      await save(latest);
      saved = text;
      show("saved");
    } catch (error) {
      show("failed", error as Error);
    }
    isGoing = false;
    // What was written meanwhile goes after it.
    if (JSON.stringify(latest) !== text) await now();
  };
  const change = (value: T, by: Save<T>, ms: number): void => {
    [latest, save] = [value, by];
    clearTimeout(clock);
    if (isGoing) return;
    if (JSON.stringify(value) === saved) return show("saved");
    show("waiting");
    clock = setTimeout(() => void now(), ms);
  };
  return { change, now };
}

/** What a page has of something that saves itself. */
export interface Autosave {
  state: SaveState;
  error: Error | undefined;
  /** At once, such as for a button or once more after it failed. */
  saveNow: () => Promise<void>;
}

/**
 * Saves what somebody writes once they pause, and what is left when they go. What is wrong has to be thrown, as `ask` does.
 * @example useAutosave(draft, (draft) => ask("/api/actions/save-draft", draft))
 */
export function useAutosave<T>(value: T, save: Save<T>, ms = 800): Autosave {
  const [now, setNow] = useState<{ state: SaveState; error?: Error | undefined }>({
    state: "saved",
  });
  const [saver] = useState(() => createSaver(value, (state, error) => setNow({ state, error })));
  const text = JSON.stringify(value);
  const latest = useRef(save);
  useEffect(() => void (latest.current = save));
  useEffect(() => saver.change(value, (one) => latest.current(one), ms), [saver, text, ms]);
  useEffect(() => {
    const go = () => void saver.now();
    const hide = () => document.visibilityState === "hidden" && go();
    addEventListener("online", go);
    document.addEventListener("visibilitychange", hide);
    return () => {
      removeEventListener("online", go);
      document.removeEventListener("visibilitychange", hide);
      go();
    };
  }, [saver]);
  useUnload(now.state !== "saved");
  return { state: now.state, error: now.error, saveNow: saver.now };
}

/** The browser asks before it closes the page. It has words of its own. */
function useUnload(isChanged: boolean, isSure?: { current: boolean }): void {
  useEffect(() => {
    if (!isChanged) return;
    const ask = (event: BeforeUnloadEvent) => isSure?.current || event.preventDefault();
    addEventListener("beforeunload", ask);
    return () => removeEventListener("beforeunload", ask);
  }, [isChanged, isSure]);
}

/** Whether another page comes, and not only another word in the address of this one. */
const isLeaving = (event: NavigateEvent): boolean =>
  event.cancelable &&
  !event.hashChange &&
  event.downloadRequest === null &&
  new URL(event.destination.url).pathname !== location.pathname;

/**
 * Asks before somebody leaves a page with something unsaved, by a link or by closing it.
 * @example useLeaveWarning(form.isChanged, "Leave without saving?")
 */
export function useLeaveWarning(isChanged: boolean, question: string): void {
  const isSure = useRef(false); // asked already, so the browser needn't
  useUnload(isChanged, isSure);
  useEffect(() => {
    // A browser from before 2026 has no `navigation`: there each page is loaded anew, and it asks by itself.
    const { navigation } = globalThis as { navigation?: Navigation };
    if (!isChanged || !navigation) return;
    const ask = (event: NavigateEvent) => {
      isSure.current = isLeaving(event) && confirm(question);
      if (isLeaving(event) && !isSure.current) event.preventDefault();
    };
    navigation.addEventListener("navigate", ask);
    return () => navigation.removeEventListener("navigate", ask);
  }, [isChanged, question]);
}

/** A value with what it was before. */
export interface Undo<T> {
  value: T;
  set: (value: T) => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
}
interface Past<T> {
  all: readonly T[];
  at: number;
}
/** So many steps back are kept. */
const STEPS = 100;

/**
 * A value whose changes can be taken back, a hundred steps far.
 * @example const { value, set, undo, canUndo } = useUndo(drawing)
 */
export function useUndo<T>(first: T): Undo<T> {
  const [{ all, at }, setPast] = useState<Past<T>>({ all: [first], at: 0 });
  const go = useCallback(
    (by: number) =>
      setPast((old) => ({ ...old, at: Math.min(Math.max(old.at + by, 0), old.all.length - 1) })),
    [],
  );
  const set = useCallback((value: T) => {
    setPast((old) => {
      if (Object.is(old.all[old.at], value)) return old;
      const kept = [...old.all.slice(0, old.at + 1), value].slice(-STEPS - 1);
      return { all: kept, at: kept.length - 1 };
    });
  }, []);
  return {
    value: all[at]!,
    set,
    undo: useCallback(() => go(-1), [go]),
    redo: useCallback(() => go(1), [go]),
    canUndo: at > 0,
    canRedo: at < all.length - 1,
  };
}

/** Where somebody stands in a form of several steps. */
export interface Steps<S> {
  step: S;
  /** Counted from 1, as people do: "2 of 3". */
  number: number;
  count: number;
  isFirst: boolean;
  isLast: boolean;
  next: () => void;
  back: () => void;
  go: (step: S) => void;
}

/**
 * A form in several steps. When one leaves the list, such as the address of somebody who picks it up, the next one takes its place.
 * @example useSteps(["who", "when", "pay"])
 */
export function useSteps<const S extends string>(steps: readonly S[]): Steps<S> {
  const last = steps.length - 1;
  if (last < 0) throw new Error('useSteps needs at least one step: useSteps(["who", "when"]).');
  const [stood, setStood] = useState({ step: steps[0]!, at: 0 });
  const found = steps.indexOf(stood.step);
  const at = found < 0 ? Math.min(stood.at, last) : found;
  const goTo = (to: number) => {
    const next = Math.min(Math.max(to, 0), last);
    setStood({ step: steps[next]!, at: next });
  };
  return {
    step: steps[at]!,
    number: at + 1,
    count: steps.length,
    isFirst: at === 0,
    isLast: at === last,
    next: () => goTo(at + 1),
    back: () => goTo(at - 1),
    go: (step) => goTo(steps.indexOf(step)),
  };
}
