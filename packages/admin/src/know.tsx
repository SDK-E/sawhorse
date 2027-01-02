import { useCallback, useEffect, useState, type ReactNode } from "react";
import { ask, EmptyState, List, ListItem, Value, type FieldProps } from "sawhorse/react";

export type Row = { id: string } & Record<string, unknown>;
export type Field = FieldProps["field"];
/** What these pages know of a thing in the project. */
export interface Known {
  kind: string;
  name: string;
  title: string;
  description?: string;
  fields?: readonly Field[];
  /** Of a model: who may read it, all its rules, and whether whoever looks may write every record. */
  read?: string | string[];
  rules?: string[];
  writes?: boolean;
  roles?: string[];
  asks?: boolean | string;
  schedule?: string;
}
export interface About {
  name: string;
  menu: { label: string; href: string }[];
  who: string;
  roles: string[];
  things: Known[];
  readErrors?: boolean;
  currency?: string;
}
/** A call as it stands in a list. Of others' calls one has the code of an error, not its text. */
export interface Line {
  id: string;
  name: string;
  title: string;
  /** For whom, in words. */
  by: string;
  agent: string | null;
  status: string;
  trouble: string | null;
  code: string | null;
  tries: number;
  /** How often the same failed. */
  times?: number;
  at: string;
  ended: string | null;
}

/** An answer of the server. It is asked again when the page says so, or every few seconds. */
export function useAsked<T>(path: string, every = 0) {
  const [said, setSaid] = useState<{ value?: T; error?: Error }>({});
  const again = useCallback(
    () =>
      ask<T>(path).then(
        (value) => setSaid({ value }),
        (error: Error) => setSaid({ error }),
      ),
    [path],
  );
  useEffect(() => {
    void again();
    const clock = every > 0 && setInterval(() => document.hidden || void again(), every);
    return () => clearInterval(clock || undefined);
  }, [again, every]);
  return { ...said, again };
}

interface UntilProps<T> {
  asked: { value?: T; error?: Error };
  children: (value: T) => ReactNode;
}
/** What was asked for, once it is here. Until then, or when it is refused, words that say so. */
export function Until<T>({ asked: { value, error }, children }: UntilProps<T>) {
  if (value !== undefined) return children(value);
  return <EmptyState title={error?.message ?? "Loading"} loading={!error} />;
}

/** Columns of a table: the name of each value, and what stands above it. */
export const columnsOf = (labels: Record<string, string>) =>
  Object.entries(labels).map(([id, label]) => ({ id, label }));

/** A value that is no field of a model: a moment, or anything that was given. */
export const show = (value: unknown, type = "") => (
  <Value field={{ name: "", label: "", type }} value={value} />
);

/** Names and values, without those that have none. */
export const factsOf = (all: object) =>
  Object.entries(all).flatMap(([label, value]) =>
    value == null ? [] : [{ label, value: show(value) }],
  );

interface Entry {
  id: string;
  title: string;
  description?: string | undefined;
  urgent?: boolean;
  href?: string;
  /** When it was, or another short word at the end. */
  end?: string | undefined;
}
/** Lines that lead somewhere. */
export const Lines = (said: { label: string; of: readonly Entry[]; empty?: string }) => (
  <List label={said.label} empty={said.empty ?? "Nothing."}>
    {said.of.map(({ end, description = "", ...line }) => (
      <ListItem key={line.id} {...{ description, ...line }} value={<small>{show(end)}</small>} />
    ))}
  </List>
);
