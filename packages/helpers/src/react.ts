import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { localDate, now as rightNow, today } from "./dates.ts";
import { readerNow } from "./here.ts";

type Typed = { target: { value: string; checked?: boolean; type?: string } };
const typed = (given: unknown): unknown => {
  const target = (given as Typed | null)?.target;
  if (!target || typeof target !== "object") return given;
  return target.type === "checkbox" ? target.checked : target.value;
};

/** What a field gets to show a value and to change it. */
export interface Bound<V> {
  name: string;
  value: V;
  checked?: boolean;
  onChange: (given: V | { target: object }) => void;
}

/** The fields of a form of your own. */
export interface Form<T> {
  values: T;
  /** Changes some of them. */
  set: (changes: Partial<T>) => void;
  /** For an `<input>`, `<select>` or `<textarea>`, and for the fields of the kit. */
  bind: <K extends keyof T & string>(name: K) => Bound<T[K]>;
  /** Whether anything is other than at first. */
  isChanged: boolean;
  /** As at first, or as you say. */
  reset: (to?: T) => void;
}

/**
 * Several fields in one place, for a form you draw yourself. `<ActionForm>` draws one by itself.
 * @example useForm({ name: "", news: true })
 */
export function useForm<T extends object>(first: T): Form<T> {
  const [start, setStart] = useState(first);
  const [values, setValues] = useState(first);
  const set = useCallback(
    (changes: Partial<T>) => setValues((old) => ({ ...old, ...changes })),
    [],
  );
  const reset = useCallback(
    (to?: T) => {
      if (to) setStart(to);
      setValues(to ?? start);
    },
    [start],
  );
  const bind = <K extends keyof T & string>(name: K): Bound<T[K]> => ({
    name,
    value: values[name],
    ...(typeof values[name] === "boolean" && { checked: values[name] }),
    onChange: (given) => set({ [name]: typed(given) } as Partial<T>),
  });
  const isChanged = JSON.stringify(values) !== JSON.stringify(start);
  return { values, set, bind, isChanged, reset };
}

/**
 * Copies a text, and says for two seconds that it did.
 * @example useCopy()
 */
export function useCopy(): { copied: boolean; copy: (text: string) => Promise<boolean> } {
  const [times, setTimes] = useState(0);
  const copied = times > 0;
  useEffect(() => {
    if (!times) return;
    const end = setTimeout(() => setTimes(0), 2000);
    return () => clearTimeout(end);
  }, [times]);
  const copy = useCallback(async (text: string) => {
    const isDone = await navigator.clipboard.writeText(text).then(
      () => true,
      () => false,
    );
    if (isDone) setTimes((old) => old + 1);
    return isDone;
  }, []);
  return { copied, copy };
}

const begun = (): string => readerNow().drawn ?? rightNow();

/**
 * This moment, looked at again each minute or as often as you say. It begins with the moment the server drew the page.
 * @example useNow(60_000)
 */
export function useNow(every = 60_000): string {
  const [now, setNow] = useState(begun);
  useEffect(() => {
    const look = () => setNow(rightNow());
    look();
    const again = setInterval(look, every);
    return () => clearInterval(again);
  }, [every]);
  return now;
}

/**
 * Today where the reader is. It changes at midnight by itself.
 * @example useToday()
 */
export function useToday(zone?: string): string {
  const [date, setDate] = useState(() => localDate(begun(), zone));
  useEffect(() => {
    const look = () => setDate(today(zone));
    look();
    const again = setInterval(look, 30_000);
    return () => clearInterval(again);
  }, [zone]);
  return date;
}

/**
 * A value that follows once it has been still for so long. For a search while somebody types.
 * @example useDebounce(text, 300)
 */
export function useDebounce<T>(value: T, ms = 300): T {
  const [late, setLate] = useState(value);
  useEffect(() => {
    const end = setTimeout(() => setLate(value), ms);
    return () => clearTimeout(end);
  }, [value, ms]);
  return late;
}

const KEPT = "sawhorse:kept";
const hear = (key: string) => (tell: () => void) => {
  const told = (event: Event) => {
    const which = event instanceof StorageEvent ? event.key : (event as CustomEvent<string>).detail;
    if (which === key || which === null) tell();
  };
  addEventListener("storage", told);
  addEventListener(KEPT, told);
  return () => {
    removeEventListener("storage", told);
    removeEventListener(KEPT, told);
  };
};

/**
 * A value that this browser keeps, the same in all its tabs. Where nothing can be kept, it lasts as long as the page.
 * @example useLocalStorage("side", "left")
 */
export function useLocalStorage<T>(key: string, first: T): [T, (value: T) => void] {
  const own = useRef<string>(undefined);
  const read = () => {
    try {
      return localStorage.getItem(key) ?? undefined;
    } catch {
      return own.current;
    }
  };
  const kept = useSyncExternalStore(
    useMemo(() => hear(key), [key]),
    read,
    () => undefined,
  );
  const begin = useRef(first).current;
  const value = useMemo(() => {
    try {
      return kept === undefined ? begin : (JSON.parse(kept) as T);
    } catch {
      return begin; // somebody else wrote it
    }
  }, [kept, begin]);
  const set = useCallback(
    (next: T) => {
      own.current = JSON.stringify(next);
      try {
        localStorage.setItem(key, own.current);
      } catch {
        // A full or a closed store: it stays in `own`.
      }
      dispatchEvent(new CustomEvent(KEPT, { detail: key }));
    },
    [key],
  );
  return [value, set];
}

/** What the browser says about a question of CSS, and hears when it changes. */
const useMedia = (query: string): boolean =>
  useSyncExternalStore(
    useCallback(
      (tell) => {
        const asked = matchMedia(query);
        asked.addEventListener("change", tell);
        return () => asked.removeEventListener("change", tell);
      },
      [query],
    ),
    () => matchMedia(query).matches,
    () => false,
  );

/**
 * Whether the screen is as narrow as a phone. What CSS can do alone is better done there.
 * @example useIsMobile()
 */
export const useIsMobile = (): boolean => useMedia("(max-width: 640px)");

const online = (tell: () => void) => {
  addEventListener("online", tell);
  addEventListener("offline", tell);
  return () => {
    removeEventListener("online", tell);
    removeEventListener("offline", tell);
  };
};

/**
 * Whether the browser has a connection.
 * @example useOnline()
 */
export const useOnline = (): boolean =>
  useSyncExternalStore(
    online,
    () => navigator.onLine,
    () => true,
  );

const WRITING = "input, textarea, select, [contenteditable]";
const isWriting = ({ target }: KeyboardEvent): boolean =>
  target instanceof HTMLElement && target.closest(WRITING) !== null;

function isAsked(keys: string, event: KeyboardEvent): boolean {
  const parts = keys.split("+");
  const key = parts.at(-1) || "+";
  const mod = /mac|iphone|ipad/i.test(navigator.userAgent) ? event.metaKey : event.ctrlKey;
  // A sign such as "?" needs Shift on many keyboards, so there Shift doesn't count.
  const isSign = key.length === 1 && !/[a-z]/.test(key);
  return (
    event.key.toLowerCase() === key &&
    mod === parts.includes("mod") &&
    event.altKey === parts.includes("alt") &&
    (isSign || event.shiftKey === parts.includes("shift")) &&
    (mod || event.altKey || key === "escape" || !isWriting(event))
  );
}

/**
 * Calls something when its keys are pressed: `mod` is ⌘ on a Mac and Ctrl elsewhere. A letter alone stays quiet while somebody types.
 * @example useShortcut("mod+k", openSearch)
 */
export function useShortcut(keys: string, work: (event: KeyboardEvent) => void): void {
  const latest = useRef(work);
  useEffect(() => void (latest.current = work));
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.isComposing || !isAsked(keys.toLowerCase(), event)) return;
      event.preventDefault();
      latest.current(event);
    };
    addEventListener("keydown", press);
    return () => removeEventListener("keydown", press);
  }, [keys]);
}

/**
 * Brings more once the end of a list comes near. Give the result to an element behind the last one as its `ref`.
 * @example useInfiniteScroll(messages.more)
 */
export function useInfiniteScroll(
  more: (() => unknown) | undefined,
): (end: Element | null) => void {
  const latest = useRef(more);
  useEffect(() => void (latest.current = more));
  const isOver = more === undefined;
  return useCallback(
    (end) => {
      if (!end || isOver) return;
      let isBusy = false;
      const look = new IntersectionObserver(
        async ([seen]) => {
          if (!seen?.isIntersecting || isBusy) return;
          isBusy = true;
          try {
            await latest.current?.();
          } finally {
            isBusy = false;
          }
          // Looks again: after a short answer the end may still be in sight.
          look.unobserve(end);
          look.observe(end);
        },
        { rootMargin: "400px" },
      );
      look.observe(end);
      return () => look.disconnect();
    },
    [isOver],
  );
}

/** Which of a list are chosen. */
export interface Selection<K> {
  chosen: readonly K[];
  has: (key: K) => boolean;
  toggle: (key: K) => void;
  /** All of them, or none when all were chosen. */
  toggleAll: () => void;
  isAll: boolean;
  clear: () => void;
}

/**
 * Which ones of a list somebody has chosen. Those that leave the list are no longer chosen.
 * @example useSelection(guests.map((guest) => guest.id))
 */
export function useSelection<K extends string | number>(keys: readonly K[]): Selection<K> {
  const [picked, setPicked] = useState<ReadonlySet<K>>(new Set());
  const chosen = keys.filter((key) => picked.has(key));
  const isAll = keys.length > 0 && chosen.length === keys.length;
  return {
    chosen,
    isAll,
    has: (key) => picked.has(key),
    toggle: (key) => setPicked((old) => old.symmetricDifference(new Set([key]))),
    toggleAll: () => setPicked(new Set(isAll ? [] : keys)),
    clear: () => setPicked(new Set()),
  };
}
