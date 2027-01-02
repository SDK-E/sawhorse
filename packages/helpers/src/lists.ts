import * as kit from "es-toolkit";
import { languageOf, once } from "./here.ts";

/** A field by its name, or a function that gives what counts. */
export type By<T> = (keyof T & string) | ((one: T) => unknown);
const reader = <T>(by: By<T>): ((one: T) => unknown) =>
  typeof by === "function" ? by : (one) => one[by];

/**
 * Each value once.
 * @example unique(["a", "b", "a"]) // ["a", "b"]
 */
export const unique = <T>(list: Iterable<T>): T[] => [...new Set(list)];

/**
 * The first of those that are the same by a field.
 * @example uniqueBy([{ id: 1 }, { id: 2 }, { id: 1 }], "id") // [{ id: 1 }, { id: 2 }]
 */
export const uniqueBy = <T>(list: readonly T[], by: By<T>): T[] => kit.uniqBy(list, reader(by));

/**
 * Without what is empty: undefined, null, false, 0 and "".
 * @example compact(["Ada", undefined, "", "Bob"]) // ["Ada", "Bob"]
 */
export const compact = <T>(list: readonly T[]): Exclude<T, null | undefined | false | 0 | "">[] =>
  kit.compact(list) as Exclude<T, null | undefined | false | 0 | "">[];

/**
 * Finds them by a field from now on. For a list under each key take `Object.groupBy`.
 * @example keyBy([{ id: "a", name: "Ada" }], "id") // { a: { id: "a", name: "Ada" } }
 */
export const keyBy = <T>(list: readonly T[], by: By<T>): Record<string, T> =>
  kit.keyBy(list, (one) => String(reader(by)(one)));

/**
 * How many there are of each.
 * @example countBy([{ kind: "tea" }, { kind: "tea" }, { kind: "milk" }], "kind") // { tea: 2, milk: 1 }
 */
export const countBy = <T>(list: readonly T[], by: By<T>): Record<string, number> =>
  kit.countBy(list, (one) => String(reader(by)(one)));

/** Adding 0.1 and 0.2 leaves dust far behind the point. */
const clean = (number: number): number => Number(number.toPrecision(15));

/**
 * All of them together, so that 0.1 and 0.2 are 0.3.
 * @example sum([0.1, 0.2]) // 0.3
 */
export const sum = (list: readonly number[]): number => clean(kit.sum(list));

/**
 * Adds up a field. What is missing counts as nothing. It rounds nothing, it only keeps 15 digits, so that no dust stays: for cents with parts of a cent take `round(sumBy(lines, "price"), 2)`.
 * @example sumBy([{ price: 2.5 }, { price: 4 }], "price") // 6.5
 */
export const sumBy = <T>(list: readonly T[], by: By<T>): number =>
  sum(list.map((one) => Number(reader(by)(one) ?? 0)));

/** Names as people order them, and what is missing at the end. */
function compare(one: unknown, other: unknown): number {
  if (one === other) return 0;
  if (one === undefined || one === null) return 1;
  if (other === undefined || other === null) return -1;
  if (typeof one === "string" && typeof other === "string")
    return once(Intl.Collator, languageOf(), { numeric: true }).compare(one, other);
  return one < other ? -1 : one > other ? 1 : 0;
}

/**
 * In order of one field or several, `-` for the last first, as in `list({ order: "-at" })`. What is missing stands at the end.
 * @example sortBy([{ name: "Zoe" }, { name: "Élan" }], "name") // [{ name: "Élan" }, { name: "Zoe" }]
 * @example sortBy([{ at: 1 }, { at: 3 }], "-at") // [{ at: 3 }, { at: 1 }]
 */
export function sortBy<T>(
  list: Iterable<T>,
  ...by: readonly (By<T> | `-${keyof T & string}`)[]
): T[] {
  const all = by.map((one) => {
    const isBack = typeof one === "string" && one.startsWith("-");
    return { isBack, read: reader((isBack ? (one as string).slice(1) : one) as By<T>) };
  });
  return [...list].toSorted((one, other) => {
    for (const { isBack, read } of all) {
      const [a, b] = [read(one), read(other)];
      const isMissing = a == null || b == null;
      const order = compare(a, b);
      if (order !== 0) return isBack && !isMissing ? -order : order;
    }
    return 0;
  });
}

/**
 * The one with the most of something, and `minBy` the one with the least. Works for dates and words too.
 * @example maxBy([{ at: "2026-01-02" }, { at: "2026-03-01" }], "at") // { at: "2026-03-01" }
 */
export const maxBy = <T>(list: readonly T[], by: By<T>): T | undefined => best(list, by, 1);

/**
 * The one with the least of something.
 * @example minBy([{ price: 4 }, { price: 2 }], "price") // { price: 2 }
 */
export const minBy = <T>(list: readonly T[], by: By<T>): T | undefined => best(list, by, -1);

function best<T>(list: readonly T[], by: By<T>, way: 1 | -1): T | undefined {
  const read = reader(by);
  return list
    .filter((one) => read(one) !== undefined && read(one) !== null)
    .reduce<T | undefined>(
      (found, one) =>
        found === undefined || compare(read(one), read(found)) * way > 0 ? one : found,
      undefined,
    );
}

/**
 * Those that fit, and the others.
 * @example partition([1, 2, 3], (one) => one > 1) // [[2, 3], [1]]
 */
export const partition = <T>(list: readonly T[], fits: (one: T) => boolean): [T[], T[]] =>
  kit.partition(list, fits);

/**
 * In pieces of this many.
 * @example chunk([1, 2, 3], 2) // [[1, 2], [3]]
 */
export const chunk = <T>(list: readonly T[], many: number): T[][] => kit.chunk(list, many);

/**
 * The numbers from one to another, the last one not included.
 * @example range(3) // [0, 1, 2]
 * @example range(1, 4) // [1, 2, 3]
 */
export const range = (from: number, to?: number): number[] =>
  to === undefined ? kit.range(from) : kit.range(from, to);

/**
 * In another order each time.
 * @example shuffle([7, 7]) // [7, 7]
 */
export const shuffle = <T>(list: readonly T[]): T[] => kit.shuffle(list);

/**
 * What is in the first list and not in the second.
 * @example difference([1, 2, 3], [2]) // [1, 3]
 */
export const difference = <T>(list: readonly T[], without: readonly T[]): T[] =>
  kit.difference(list, without);

/**
 * What is in both.
 * @example intersection([1, 2, 3], [2, 3, 4]) // [2, 3]
 */
export const intersection = <T>(one: readonly T[], other: readonly T[]): T[] =>
  kit.intersection(one, other);

/**
 * Some fields of an object.
 * @example pick({ id: 1, name: "Ada", born: 1815 }, ["id", "name"]) // { id: 1, name: "Ada" }
 */
export const pick = <T extends object, K extends keyof T>(
  from: T,
  names: readonly K[],
): Pick<T, K> => kit.pick(from, names);

/**
 * All fields but these.
 * @example omit({ id: 1, secret: "x" }, ["secret"]) // { id: 1 }
 */
export const omit = <T extends object, K extends keyof T>(
  from: T,
  names: readonly K[],
): Omit<T, K> => kit.omit(from, names);

/**
 * The same names with other values.
 * @example mapValues({ tea: 2, milk: 1 }, (many) => many * 10) // { tea: 20, milk: 10 }
 */
export const mapValues = <K extends string, V, R>(
  from: Readonly<Record<K, V>>,
  to: (value: V, key: K) => R,
): Record<K, R> => kit.mapValues(from, (value, key) => to(value as V, key as K)) as Record<K, R>;

/**
 * Whether two values hold the same, however deep.
 * @example isEqual({ a: [1] }, { a: [1] }) // true
 */
export const isEqual = (one: unknown, other: unknown): boolean => kit.isEqual(one, other);

/**
 * One of them at another place, as after dragging it.
 * @example move(["a", "b", "c"], 0, 2) // ["b", "c", "a"]
 */
export function move<T>(list: readonly T[], from: number, to: number): T[] {
  const all = [...list];
  all.splice(to, 0, ...all.splice(from, 1));
  return all;
}

/** One in a tree, with those under it. */
export type Branch<T> = T & { children: Branch<T>[] };

/**
 * A tree from a flat list in which each says whom it lies under. One whose parent isn't in the list stands at the top.
 * @example buildTree([{ id: 1 }, { id: 2, parent: 1 }], { parent: "parent" }) // [{ id: 1, children: [{ id: 2, parent: 1, children: [] }] }]
 */
export function buildTree<T extends object>(
  list: readonly T[],
  { id = "id" as keyof T & string, parent }: { id?: keyof T & string; parent: string },
): Branch<T>[] {
  const all = new Map(
    list.map((one) => [one[id] as unknown, { ...one, children: [] } as Branch<T>]),
  );
  const top: Branch<T>[] = [];
  for (const one of all.values())
    (all.get((one as Record<string, unknown>)[parent])?.children ?? top).push(one);
  return top;
}

/**
 * The fields in which two versions differ, each as it was and as it is.
 * @example diff({ name: "Ada", town: "London" }, { name: "Ada", town: "Paris" }) // { town: { from: "London", to: "Paris" } }
 */
export function diff<T extends object>(
  before: T,
  after: T,
): Partial<{ [K in keyof T]: { from: T[K]; to: T[K] } }> {
  const names = unique([...Object.keys(before), ...Object.keys(after)]) as (keyof T)[];
  const changed = names.filter((name) => !kit.isEqual(before[name], after[name]));
  return Object.fromEntries(
    changed.map((name) => [name, { from: before[name], to: after[name] }]),
  ) as Partial<{ [K in keyof T]: { from: T[K]; to: T[K] } }>;
}

/**
 * Puts one object over another, also what lies inside them. Both stay as they are, and a list takes the place of a list.
 * @example deepMerge({ look: { dark: false, size: 1 } }, { look: { dark: true } }) // { look: { dark: true, size: 1 } }
 */
export const deepMerge = <A extends object, B extends object>(under: A, over: B): A & B =>
  kit.toMerged(under, over) as A & B;
