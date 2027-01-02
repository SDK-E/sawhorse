import { periodsFrom } from "./period.ts";

export interface FieldLike {
  name: string;
  label: string;
  type: string;
  currency?: string;
  options?: readonly string[];
}
/** What `useGroups` gives. */
export interface Given {
  of: { name: string; title?: string; fields?: readonly FieldLike[] };
  groups: readonly object[];
  by: readonly string[];
  sum: readonly string[];
  /** Of which numbers a group has the lowest, the average and the highest. */
  spread?: readonly string[];
  loading?: boolean;
  error?: Error | undefined;
}
export type Group = Record<string, unknown> & { names?: Record<string, string> };

/** One place along the chart: a month, a kind. */
export interface Slot {
  key: string;
  label: string;
}
export interface Series extends Slot {
  /** Which of the eight colors. Eight is that of all others. */
  color: number;
  /** One for each slot. With a spread the average, and NaN where nothing was measured. */
  values: number[];
  /** From the lowest to the highest in each slot. */
  spans?: (readonly [low: number, high: number])[];
}
export interface Shape {
  slots: Slot[];
  series: Series[];
  isTime: boolean;
  isMeasured: boolean;
}
export interface Words {
  /** A server and a browser sort in the same one. */
  language: string;
  other: string;
  none: string;
  write: (value: unknown, field?: FieldLike) => string;
}
export interface Wishes {
  words: Words;
  /** Which number: one of `sum`, or `"count"`. */
  value?: string | undefined;
  /** The first and the last period, also when nothing happened in them. */
  from?: string | undefined;
  to?: string | undefined;
  /** So many kinds have a bar of their own. */
  most?: number | undefined;
}

/** More than eight colors nobody tells apart. */
const COLORS = 8;
const OTHER = "\0other";
const NONE = "\0none";
const keyOf = (value: unknown): string =>
  value === undefined || value === null ? NONE : String(value);
const sumOf = (all: readonly number[]): number => all.reduce((sum, one) => sum + one, 0);

/** What is drawn as such, and where: each of it with its sum. */
interface Kind extends Slot {
  size: number;
  /** Its place in the field. */
  place: number;
}
function kindsOf(groups: readonly Group[], by: string, given: Given, wishes: Wishes): Kind[] {
  const field = fieldOf(given, by);
  const { write, none } = wishes.words;
  const kinds = new Map<string, Kind>();
  for (const group of groups) {
    const value = group[by];
    const key = keyOf(value);
    const label = key === NONE ? none : (group.names?.[by] ?? write(value, field));
    const kind = kinds.get(key) ?? { key, label, size: 0, place: placeOf(field, value) };
    kinds.set(key, {
      ...kind,
      size: kind.size + Math.abs(sumIn([group], wishes.value ?? usualOf(given))),
    });
  }
  return [...kinds.values()];
}
/** The order of a choice and of numbers is the field's own. Others have none. */
function placeOf(field: FieldLike | undefined, value: unknown): number {
  if (value === undefined || value === null) return Infinity;
  const at = field?.options?.indexOf(String(value)) ?? -1;
  return typeof value === "number" ? value : at < 0 ? Infinity : at;
}
/** Which number is drawn when nobody says. */
export const usualOf = ({ sum, spread = [] }: Given): string => sum[0] ?? spread[0] ?? "count";
interface Spread {
  lowest: number;
  average: number;
  highest: number;
}
/** What a number comes to in all these groups. */
export const sumIn = (groups: readonly Group[], value: string): number =>
  sumOf(groups.map(({ [value]: one }) => Number((one as Spread)?.average ?? one ?? 0)));
/** Nobody reads the sixth digit of an average. */
const short = (one: number): number =>
  Number(Math.abs(one) < 1 ? one.toPrecision(3) : one.toFixed(2));
/** The spreads of several groups as one: an average counts as often as it has records. */
export function joined(groups: readonly Group[], value: string): Spread | undefined {
  const all = groups.filter((one) => typeof one[value] === "object");
  const each = (name: keyof Spread) => all.map((one) => (one[value] as Spread)[name]);
  const counts = all.map(({ count }) => Number(count));
  if (all.length === 0) return undefined;
  return {
    lowest: Math.min(...each("lowest")),
    average: short(sumOf(each("average").map((one, at) => one * counts[at]!)) / sumOf(counts)),
    highest: Math.max(...each("highest")),
  };
}
const bySize = (a: Slot & { size: number }, b: Slot & { size: number }): number => b.size - a.size;
const inOrder =
  (language: string) =>
  (a: Kind, b: Kind): number =>
    Number(a.key === NONE) - Number(b.key === NONE) ||
    (a.place === b.place ? a.label.localeCompare(b.label, language) : a.place - b.place);

/** The biggest ones, and who belongs to the others. */
function biggest(kinds: readonly Kind[], most: number): Set<string> {
  const stay = kinds.length > most ? kinds.toSorted(bySize).slice(0, most - 1) : kinds;
  return new Set(stay.map(({ key }) => key));
}

/** The field of `"paidOn:month"` is `paidOn`. */
export const fieldOf = ({ of }: Given, name = ""): FieldLike | undefined =>
  of.fields?.find((one) => one.name === name.split(":")[0]);

/** All periods from the first to the last one. */
function periodsOf(given: Given, name: string, { from, to }: Wishes): Slot[] {
  const groups = given.groups as readonly Group[];
  const keys = groups.map((group) => keyOf(group[name])).filter((key) => key !== NONE);
  const [first, last] = [from ?? keys[0], to ?? keys.at(-1)];
  const all = (first && last && periodsFrom(first, last)) || [...new Set(keys)];
  return all.map((key) => ({ key, label: key }));
}

/** The places along the chart, and where each group stands. */
function slotsOf(given: Given, wishes: Wishes): { slots: Slot[]; isTime: boolean } {
  const [name = "", step] = (given.by[0] ?? "").split(":");
  const type = fieldOf(given, name)?.type;
  if (step || type === "date") return { slots: periodsOf(given, name, wishes), isTime: true };
  const kinds = kindsOf(given.groups as readonly Group[], name, given, wishes);
  const stay = biggest(kinds, wishes.most ?? 12);
  const slots: Slot[] = kinds
    .filter(({ key }) => stay.has(key))
    .toSorted(type === "number" ? inOrder(wishes.words.language) : bySize)
    .map(({ key, label }) => ({ key, label }));
  if (stay.size < kinds.length) slots.push({ key: OTHER, label: wishes.words.other });
  return { slots, isTime: false };
}

/** What has a color of its own. A choice keeps the color of its place, whatever is shown of it. */
function seriesOf(given: Given, wishes: Wishes): (Slot & { color: number })[] {
  const [, by] = given.by;
  if (!by) return [{ key: "", label: "", color: 0 }];
  const field = fieldOf(given, by);
  const kinds = kindsOf(given.groups as readonly Group[], by, given, wishes).toSorted(
    inOrder(wishes.words.language),
  );
  const stay = biggest(kinds, COLORS);
  const isFixed = (field?.options?.length ?? COLORS + 1) <= COLORS;
  const series = kinds
    .filter(({ key }) => stay.has(key))
    .map(({ key, label, place }, at) => ({
      key,
      label,
      color: isFixed && place < COLORS ? place : at,
    }));
  if (stay.size < kinds.length)
    series.push({ key: OTHER, label: wishes.words.other, color: COLORS });
  return series;
}

/** The chart as numbers: every slot has one for every series, also where nothing was. */
export function shapeOf(given: Given, wishes: Wishes): Shape {
  const { slots, isTime } = slotsOf(given, wishes);
  const kinds = seriesOf(given, wishes);
  const [first = "", second] = given.by.map((one) => one.split(":")[0]!);
  const at = new Map(slots.map(({ key }, place) => [key, place]));
  const there = kinds.map(() => slots.map((): Group[] => []));
  const of = new Map(kinds.map(({ key }, kind) => [key, there[kind]!]));
  for (const group of given.groups as readonly Group[]) {
    const place = at.get(keyOf(group[first])) ?? at.get(OTHER);
    const one = of.get(second ? keyOf(group[second]) : "") ?? of.get(OTHER);
    if (place !== undefined) one?.[place]!.push(group);
  }
  const { value = usualOf(given) } = wishes;
  const isMeasured = given.spread?.includes(value) ?? false;
  const series = kinds.map((one, kind): Series => {
    const places = there[kind]!;
    if (!isMeasured) return { ...one, values: places.map((its) => sumIn(its, value)) };
    const all = places.map((its) => joined(its, value));
    return {
      ...one,
      values: all.map((its) => its?.average ?? NaN),
      spans: all.map((its) => [its?.lowest ?? NaN, its?.highest ?? NaN]),
    };
  });
  return { slots, series, isTime, isMeasured };
}

/** How high each stack goes, up and down. */
export const stacksOf = ({ slots, series }: Shape): number[] =>
  slots.flatMap((_, at) => {
    const values = series.map((one) => one.values[at]!);
    return [sumOf(values.filter((one) => one > 0)), sumOf(values.filter((one) => one < 0))];
  });

/** Where a line is drawn in one: it stops where nothing was measured for longer than usual. */
export function piecesOf(values: readonly number[]): number[][] {
  const places = values.flatMap((value, at) => (Number.isNaN(value) ? [] : at));
  const far = places.slice(1).map((at, before) => at - places[before]!);
  const usual = far.toSorted((a, b) => a - b)[Math.floor(far.length / 2)] ?? 1;
  const pieces: number[][] = [];
  for (const [n, at] of places.entries())
    if (n > 0 && far[n - 1]! <= usual * 1.5) pieces.at(-1)!.push(at);
    else pieces.push([at]);
  return pieces;
}

/** Round numbers from the lowest to the highest. Nothing is among them, unless these are measured, like a temperature. */
export function ticksOf(values: readonly number[], isWhole = false, nothing = [0]): number[] {
  const known = [...nothing, ...values].filter((one) => !Number.isNaN(one));
  const [low, high] = [Math.min(...known), Math.max(...known)];
  const rough = (high - low || 1) / 5;
  const size = 10 ** Math.floor(Math.log10(rough));
  const round = [1, 2, 5, 10].find((one) => one * size >= rough * 0.999)! * size;
  const step = Math.max(round, isWhole || high === low ? 1 : 0);
  // A hair of a difference comes from how computers add.
  const from = Math.floor(low / step + 1e-9);
  const to = Math.max(from + 1, Math.ceil(high / step - 1e-9));
  return Array.from({ length: to - from + 1 }, (_, at) =>
    Number(((from + at) * step).toPrecision(12)),
  );
}
