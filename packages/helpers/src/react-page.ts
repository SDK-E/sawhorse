import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type RefCallback,
} from "react";

const KEPT = "sawhorse:kept";
type Kind = "localStorage" | "sessionStorage";
const hear = (kind: Kind, key: string) => (tell: () => void) => {
  const told = (event: Event) => {
    const isOther = event instanceof StorageEvent && event.storageArea !== globalThis[kind];
    const which = event instanceof StorageEvent ? event.key : (event as CustomEvent<string>).detail;
    if (!isOther && (which === key || which === null)) tell();
  };
  addEventListener("storage", told);
  addEventListener(KEPT, told);
  return () => {
    removeEventListener("storage", told);
    removeEventListener(KEPT, told);
  };
};

/** A value in one of the two stores of a browser. */
function useStored<T>(kind: Kind, key: string, first: T): [T, (value: T) => void] {
  const own = useRef<string>(undefined);
  const read = () => {
    try {
      return globalThis[kind].getItem(key) ?? undefined;
    } catch {
      return own.current;
    }
  };
  const kept = useSyncExternalStore(
    useMemo(() => hear(kind, key), [kind, key]),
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
        globalThis[kind].setItem(key, own.current);
      } catch {
        // A full or a closed store: it stays in `own`.
      }
      dispatchEvent(new CustomEvent(KEPT, { detail: key }));
    },
    [kind, key],
  );
  return [value, set];
}

/**
 * A value that this browser keeps, the same in all its tabs. Where nothing can be kept, it lasts as long as the page.
 * @example useLocalStorage("side", "left")
 */
export const useLocalStorage = <T>(key: string, first: T): [T, (value: T) => void] =>
  useStored("localStorage", key, first);

/**
 * A value that this tab keeps until it is closed, such as an answer half written. It is there again after a reload.
 * @example useSessionStorage("answer", "")
 */
export const useSessionStorage = <T>(key: string, first: T): [T, (value: T) => void] =>
  useStored("sessionStorage", key, first);

/**
 * Calls something again and again, and stops with the page. Without a number of milliseconds it rests.
 * @example useInterval(() => next(), isPlaying ? 5000 : undefined)
 */
export function useInterval(work: () => void, ms: number | undefined): void {
  const latest = useRef(work);
  useEffect(() => void (latest.current = work));
  useEffect(() => {
    if (ms === undefined) return;
    const again = setInterval(() => latest.current(), ms);
    return () => clearInterval(again);
  }, [ms]);
}

/**
 * Whether something is in sight. Give the first to an element as its `ref`. `margin` counts it in sight a little before.
 * @example const [end, isVisible] = useVisible()
 */
export function useVisible(margin = "0px"): [ref: RefCallback<Element>, isVisible: boolean] {
  const [isVisible, setVisible] = useState(false);
  const ref = useCallback(
    (element: Element | null) => {
      if (!element) return;
      const look = new IntersectionObserver(
        (seen) => setVisible(seen.at(-1)?.isIntersecting ?? false),
        { rootMargin: margin },
      );
      look.observe(element);
      return () => look.disconnect();
    },
    [margin],
  );
  return [ref, isVisible];
}

/** How wide and high something is, in pixels. */
export interface Size {
  width: number;
  height: number;
}

/**
 * How large an element is, also when that changes. Both are 0 until the browser has laid it out. What CSS can do alone is better done there.
 * @example const [box, { width }] = useSize()
 */
export function useSize(): [ref: RefCallback<Element>, size: Size] {
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  const ref = useCallback((element: Element | null) => {
    if (!element) return;
    const look = new ResizeObserver(() => {
      const { width, height } = element.getBoundingClientRect();
      setSize((old) => (old.width === width && old.height === height ? old : { width, height }));
    });
    look.observe(element);
    return () => look.disconnect();
  }, []);
  return [ref, size];
}

const no = () => false as const;
/**
 * Opens what the device offers to send a page on. Where it has nothing, the address is copied. It says which of the two it was, and `false` when somebody changed their mind.
 * @example await shareLink({ title: "Summer party", url: "/party" })
 */
export async function shareLink(link: {
  title?: string;
  text?: string;
  /** Left out: this page. */
  url?: string;
}): Promise<"shared" | "copied" | false> {
  const url = new URL(link.url ?? "", location.href).href;
  const given = { ...link, url };
  if (navigator.canShare?.(given)) return navigator.share(given).then(() => "shared", no);
  return navigator.clipboard.writeText(url).then(() => "copied", no);
}
