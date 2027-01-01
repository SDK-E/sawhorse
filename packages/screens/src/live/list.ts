import { useContext, useEffect, useState } from "react";
import { VisitContext } from "../visit.ts";
import { ask, asking, listen } from "./client.ts";

/** A model as the code has it: what matters here is its name, and what its list takes and gives. */
interface Readable {
  name: string;
  // oxlint-disable-next-line typescript/no-explicit-any -- each model has options and rows of its own
  list: (options?: any) => Promise<any[]>;
}
type Row<M extends Readable> = Awaited<ReturnType<M["list"]>>[number];
/** What a page has of a list. */
export interface Listed<M extends Readable = Readable> {
  of: M;
  rows: Row<M>[];
  /** True until the first answer. */
  loading: boolean;
  error: Error | undefined;
}

/** The records of a model that this person may see. It changes by itself when anybody changes one. */
export function useList<M extends Readable>(
  model: M,
  options: NonNullable<Parameters<M["list"]>[0]> = {},
): Listed<M> {
  const { name } = model;
  const address = addressOf(name, options);
  const known = useContext(VisitContext).known(address) as Row<M>[] | undefined;
  const [seen, setSeen] = useState<{ rows: Row<M>[]; error?: Error; address?: string }>(
    known ? { rows: known, address } : { rows: [] },
  );
  useEffect(() => {
    let [here, busy, again] = [true, false, false];
    const stops = new Map<string, () => void>();
    // The server says which models it looked into: a change in any of them changes the list.
    const follow = (names: string) => {
      for (const one of names.split(","))
        if (here && !stops.has(one))
          stops.set(
            one,
            watch(one, () => void load()),
          );
    };
    const load = async (): Promise<void> => {
      if (busy) return void (again = true);
      busy = true;
      const next = await ask<Row<M>[]>(address, undefined, ({ headers }) =>
        follow(headers.get("x-models") ?? name),
      ).then(
        (rows) => ({ rows, address }),
        (error: Error) => ({ error, address }),
      );
      busy = false;
      if (here) setSeen((before) => ({ rows: before.rows, ...next }));
      if (here && again) {
        again = false;
        await load();
      }
    };
    // The page brought its records, and the line that isn't open yet begins with "look again".
    if (!known || close) void load();
    follow(name);
    return () => {
      here = false;
      for (const stop of stops.values()) stop();
    };
  }, [address, name]);
  return { of: model, rows: seen.rows, loading: seen.address === undefined, error: seen.error };
}

/** A model that is named in `with` is only its name there. */
function addressOf(name: string, options: object): string {
  const said = JSON.stringify({ names: true, ...options }, (_, one) =>
    one?.kind === "model" ? one.name : one,
  );
  return `/api/models/${name}?options=${encodeURIComponent(said)}`;
}

const watched = new Map<string, Set<() => void>>();
/** What the open line tells of: nothing while it is broken. */
let heard: readonly string[] = [];
let close: (() => void) | undefined;
let soon: ReturnType<typeof setTimeout> | undefined;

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
      for (const [one, all] of watched)
        if (name === one || (name === null && !fresh.includes(one)))
          for (const changed of all) changed();
    };
    const stop = listen(`/api/live?of=${names.join(",")}`, hear, () => (heard = []));
    close = () => {
      stop();
      before?.();
    };
  }, 20);
}
