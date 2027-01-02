import { useCallback, useContext, useMemo, useSyncExternalStore } from "react";
import { VisitContext } from "./visit.ts";

/** What the page wrote after the question mark since it was opened. It counts until another page is there, which is another visit. */
let written: { on: unknown; search: string } | undefined;
const readers = new Set<() => void>();
const hear = (tell: () => void) => {
  readers.add(tell);
  return () => void readers.delete(tell);
};

function useSearch(): [search: string, write: (search: string) => void] {
  // Each opened page brings answers of its own: by them one tells it from the one before.
  const { search, known: on } = useContext(VisitContext);
  const now = useSyncExternalStore(
    hear,
    () => (written?.on === on ? written.search : search),
    () => search,
  );
  const write = useCallback(
    (next: string) => {
      written = { on, search: next };
      // The place in the history stays the same, so that "back" leaves the page.
      history.replaceState(history.state, "", `${location.pathname}${next}${location.hash}`);
      for (const tell of readers) tell();
    },
    [on],
  );
  return [now, write];
}

/** What stands after the question mark, also while the server draws the page: `useSearchParams().get("town")`. */
export function useSearchParams(): URLSearchParams {
  const [search] = useSearch();
  return useMemo(() => new URLSearchParams(search), [search]);
}

type Plain = string | number | boolean;
/** A word such as "left" stands for any text. */
type Wide<T> = T extends string ? string : T extends number ? number : boolean;

/** One value out of the address, and the function that writes it there: `const [town, setTown] = useSearchParam("town", "")`. It is still so after a reload, and the address can be sent to others. What is as at first isn't written. */
export function useSearchParam<const T extends Plain>(
  name: string,
  first: T,
): [value: Wide<T>, set: (value: Wide<T>) => void] {
  const [search, write] = useSearch();
  const set = useCallback(
    (value: Plain) => {
      // From the address itself: two may be written in the same moment.
      const all = new URLSearchParams(location.search);
      if (value === first) all.delete(name);
      else all.set(name, String(value));
      write(all.size > 0 ? `?${all}` : "");
    },
    [name, first, write],
  );
  return [readAs(first, new URLSearchParams(search).get(name)) as Wide<T>, set];
}
function readAs(first: Plain, said: string | null): Plain {
  if (said === null) return first;
  if (typeof first === "boolean") return said === "true";
  if (typeof first === "string") return said;
  return said.trim() !== "" && Number.isFinite(Number(said)) ? Number(said) : first;
}
