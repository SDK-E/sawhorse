import { useContext, useEffect, useMemo, useState } from "react";
import { VisitContext } from "../visit.ts";
import { ask, asking, listen } from "./client.ts";

/** A model as the code has it: what matters here is its name, and what its list takes and gives. */
interface Readable {
  name: string;
  // oxlint-disable-next-line typescript/no-explicit-any -- each model has options and rows of its own
  list: (options?: any) => Promise<any[]>;
}
type Row<M extends Readable> = Awaited<ReturnType<M["list"]>>[number];
type Filters = Readonly<Record<string, unknown>>;
/** What a page has of a list. */
export interface Listed<M extends Readable = Readable> {
  of: M;
  rows: Row<M>[];
  /** True until all that was asked for is there. Before that, `rows` may be a part of it. */
  loading: boolean;
  error: Error | undefined;
  /** Brings the next ones. Undefined when these are all. */
  more: (() => void) | undefined;
  /** How they are ordered now: `"name"`, or `"-born"`. */
  order: string | undefined;
  /** Orders them in another way. */
  sort: (order: string) => void;
  /** What they are filtered by now, beside what the page has decided. */
  filters: Filters;
  /** Only those: `{ name: { has: "an" } }`. What the page has decided stays. */
  filter: (by: Filters) => void;
  /** What the page has decided. */
  where: Filters;
  /** How many were asked for at once: `Infinity` for all, such as for a sum. Left out: 100, and a `Table` offers the next ones itself. */
  limit: number | undefined;
}
/** The rows a page brought, or that came later: in parts, each with one more when there are more. */
interface Seen<R> {
  parts: R[][];
  address?: string;
  error?: Error | undefined;
}

/** What a server gives at once. More than that comes in pieces. */
const PIECE = 500;
/** More than a page should hold. */
const MOST = 50_000;

/** The records of a model that this person may see. It changes by itself when anybody changes one. */
export function useList<M extends Readable>(
  model: M,
  given: NonNullable<Parameters<M["list"]>[0]> = {},
): Listed<M> {
  const { name } = model;
  const { options, ...asked } = useAsked(given);
  const { limit, skip = 0 } = options as { limit?: number; skip?: number };
  const size = Math.min(limit ?? 100, PIECE);
  const asks = limit === undefined ? options : { ...options, limit: size };
  const address = listOf(name, asks);
  const known = useContext(VisitContext).known(address) as Row<M>[] | undefined;
  const [seen, setSeen] = useState<Seen<Row<M>>>(
    known ? { parts: [known], address } : { parts: [] },
  );
  const [pressed, setPressed] = useState({ address, times: 1 });
  const times = pressed.address === address ? pressed.times : 1;
  const wanted = times * (limit ?? size);
  useEffect(() => {
    const at = (part: number) =>
      part === 0 ? address : listOf(name, { ...asks, skip: skip + part * size });
    const keep = (next: Partial<Seen<Row<M>>>) =>
      setSeen((before) => ({ parts: before.parts, address, ...next }));
    const before = seen.address === address ? seen.parts.length : 0;
    return follow(name, { at, size, wanted, before }, !isEnough(known, size, wanted), keep);
  }, [address, name, wanted]);
  const { rows, loading, isMore } = useRows(seen, size, wanted, limit);
  const more = isMore && !loading ? () => setPressed({ address, times: times + 1 }) : undefined;
  return { of: model, rows, loading, error: seen.error, more, limit, ...asked };
}
/** What the page asks for, and what somebody made of it since by sorting and filtering. */
function useAsked(given: { order?: string; where?: Filters }) {
  const { where = {} } = given;
  const [order, sort] = useState(given.order);
  const [filters, filter] = useState<Filters>({});
  const options = {
    ...given,
    ...(order && { order }),
    ...(Object.keys(filters).length > 0 && { where: { ...filters, ...where } }),
  };
  return { options, order, sort, filters, filter, where };
}

/** The rows in all pieces: the same array until something changes, because a page may hold on to it. */
function useRows<R extends { id?: unknown }>(
  { parts, address, error }: Seen<R>,
  size: number,
  wanted: number,
  limit = size,
) {
  const all = useMemo(() => joined(parts, size), [parts, size]);
  const rows = useMemo(() => all.slice(0, wanted), [all, wanted]);
  const isMore = all.length > wanted || (parts.at(-1)?.length ?? 0) > size;
  // Only the piece that came with the page is there, and more were wanted.
  const isFirst = isMore && parts.length === 1 && size < limit && !error;
  return { rows, isMore, loading: address === undefined || isFirst };
}
/** What came with the page is all that is wanted now. */
const isEnough = (known: readonly unknown[] | undefined, size: number, wanted: number): boolean =>
  known !== undefined && (known.length <= size || wanted <= size);

interface Pieces {
  size: number;
  wanted: number;
  /** How many were there already. */
  before: number;
}
/** Brings pieces until there are as many as wanted. Those that were there `before` come at once, the others one after the other. */
export async function bring<R>(
  get: (at: number) => Promise<R[]>,
  { size, wanted, before }: Pieces,
): Promise<R[][]> {
  const parts = await Promise.all(Array.from({ length: before || 1 }, (_, at) => get(at)));
  const isMore = () => parts.at(-1)!.length > size;
  while (isMore() && parts.length * size < Math.min(wanted, MOST))
    parts.push(await get(parts.length));
  if (isMore() && parts.length * size < wanted)
    throw new Error("These are more than 50,000. Let an action add them up on the server.");
  const end = parts.findIndex((part) => part.length <= size);
  return end < 0 ? parts : parts.slice(0, end + 1);
}

/** Asks for all parts of a list, and again when anybody changes something in it. */
export function follow<R>(
  name: string,
  { at, before, ...pieces }: Pieces & { at: (part: number) => string },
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
  const one = (part: number) =>
    ask<R[]>(at(part), undefined, ({ headers }) => hear(headers.get("x-models") ?? name));
  const load = async (): Promise<void> => {
    if (busy) return void (again = true);
    busy = true;
    const next = await bring(one, { ...pieces, before }).then(
      (parts) => ((before = parts.length), { parts }),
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

export const listOf = (name: string, asks: object): string =>
  addressOf(name, { names: true, next: true, ...asks });
/** A model that is named in `with` is only its name there. */
export function addressOf(name: string, options: object): string {
  const said = JSON.stringify(options, (_, one) => {
    if (one === Infinity) return "all"; // JSON has no word for it
    return one?.kind === "model" ? one.name : one;
  });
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
