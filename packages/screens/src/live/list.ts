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
  /** Brings the next ones. Undefined when these are all. */
  more: (() => void) | undefined;
  /** How many were asked for at once. Left out: 100, and a `Table` offers the next ones itself. */
  limit: number | undefined;
}
/** The rows a page brought, or that came later: in parts, each with one more when there are more. */
interface Seen<R> {
  parts: R[][];
  address?: string;
  error?: Error | undefined;
}

/** The records of a model that this person may see. It changes by itself when anybody changes one. */
export function useList<M extends Readable>(
  model: M,
  options: NonNullable<Parameters<M["list"]>[0]> = {},
): Listed<M> {
  const { name } = model;
  const { limit, skip = 0 } = options as { limit?: number; skip?: number };
  const size = Math.min(limit ?? 100, 500);
  const address = addressOf(name, options);
  const known = useContext(VisitContext).known(address) as Row<M>[] | undefined;
  const [seen, setSeen] = useState<Seen<Row<M>>>(
    known ? { parts: [known], address } : { parts: [] },
  );
  const [wanted, setWanted] = useState({ address, parts: 1 });
  const parts = wanted.address === address ? wanted.parts : 1;
  useEffect(() => {
    const all = Array.from({ length: parts }, (_, at) =>
      at === 0 ? address : addressOf(name, { ...options, skip: skip + at * size }),
    );
    const keep = (next: Partial<Seen<Row<M>>>) =>
      setSeen((before) => ({ parts: before.parts, address, ...next }));
    return follow(name, all, !known || parts > 1, keep);
  }, [address, name, parts]);
  const isMore = (seen.parts.at(-1)?.length ?? 0) > size;
  return {
    of: model,
    rows: joined(seen.parts, size),
    loading: seen.address === undefined,
    error: seen.error,
    more: isMore ? () => setWanted({ address, parts: seen.parts.length + 1 }) : undefined,
    limit,
  };
}

/** Asks for all parts of a list, and again when anybody changes something in it. */
function follow<R>(
  name: string,
  all: readonly string[],
  now: boolean,
  keep: (next: Partial<Seen<R>>) => void,
): () => void {
  let [here, busy, again] = [true, false, false];
  const stops = new Map<string, () => void>();
  // The server says which models it looked into: a change in any of them changes the list.
  const hear = (names: string) => {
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
    const next = await Promise.all(
      all.map((one) =>
        ask<R[]>(one, undefined, ({ headers }) => hear(headers.get("x-models") ?? name)),
      ),
    ).then(
      (parts) => ({ parts }),
      (error: Error) => ({ error }),
    );
    busy = false;
    if (here) keep(next);
    if (here && again) {
      again = false;
      await load();
    }
  };
  // The page brought its records, and the line that isn't open yet begins with "look again".
  if (now || close) void load();
  hear(name);
  return () => {
    here = false;
    for (const stop of stops.values()) stop();
  };
}

/** One that moved down between two answers stands in both. */
function joined<R extends { id?: unknown }>(parts: R[][], size: number): R[] {
  const rows = parts.flatMap((part) => part.slice(0, size));
  if (parts.length < 2) return rows;
  return [...new Map(rows.map((row) => [row.id, row])).values()];
}

/** A model that is named in `with` is only its name there. */
function addressOf(name: string, options: object): string {
  const said = JSON.stringify({ names: true, next: true, ...options }, (_, one) =>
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
