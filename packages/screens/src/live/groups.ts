import { useContext, useEffect, useState } from "react";
import { useZone, type FieldInfo } from "../values.ts";
import { VisitContext } from "../visit.ts";
import { addressOf, follow } from "./list.ts";

/** A model as the code has it: what matters here is its name, and what its groups take and give. */
interface Groupable {
  name: string;
  fields?: readonly FieldInfo[];
  // oxlint-disable-next-line typescript/no-explicit-any -- each model has options and groups of its own
  groups: (options?: any) => Promise<any[]>;
}
type Group<M extends Groupable> = Awaited<ReturnType<M["groups"]>>[number];
/** What a page has of the sums of a model. */
export interface Grouped<M extends Groupable = Groupable, G = Group<M>> {
  of: M;
  groups: G[];
  /** What those in one group have in common, and what was added up or compared: as it was asked. */
  by: readonly string[];
  sum: readonly string[];
  spread: readonly string[];
  loading: boolean;
  error: Error | undefined;
}
interface Seen {
  address?: string;
  parts?: unknown[][];
  error?: Error | undefined;
}

const all = (one: string | readonly string[] = []): readonly string[] => [one].flat();

const isStepOf = (name: string) => (one: string) => one.startsWith(`${name}:`);

/** Counts and sums of a model, of what this person may see. They change by themselves when anybody changes a record. */
export function useGroups<M extends Groupable>(
  model: M,
  given: NonNullable<Parameters<M["groups"]>[0]> = {},
): Grouped<M> {
  const { name, fields = [] } = model;
  const here = useZone();
  const [by, sum, spread] = [all(given.by), all(given.sum), all(given.spread)];
  // A day begins where the person is, as in all that is written on the page.
  const isTime = fields.some((one) => one.type === "time" && by.some(isStepOf(one.name)));
  const zone = isTime ? { zone: here } : {};
  const address = addressOf(`${name}/groups`, { names: true, ...zone, ...given, by, sum });
  const visit = useContext(VisitContext);
  const known = (visit.known(address) ?? undefined) as Group<M>[] | undefined;
  const [seen, setSeen] = useState<Seen>(known ? { address, parts: [known] } : {});
  useEffect(() => {
    const whole = { at: () => address, size: Infinity, wanted: Infinity, before: 0 };
    return follow(name, { ...whole, isThere: known !== undefined, drawn: visit.drawn }, (next) =>
      setSeen({ address, ...next }),
    );
  }, [address, name]);
  const { parts: [groups = []] = [], error } = seen;
  return { of: model, groups, by, sum, spread, loading: seen.address !== address, error };
}
