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
  loading?: boolean;
  error?: Error | undefined;
}
type Group = Record<string, unknown> & { names?: Record<string, string> };

/** One place along the chart: a month, a kind. */
export interface Slot {
  key: string;
  label: string;
}
export interface Series extends Slot {
  /** Which of the eight colors. Eight is that of all others. */
  color: number;
  /** One for each slot. */
  values: number[];
}
export interface Shape {
  slots: Slot[];
  series: Series[];
  isTime: boolean;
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
    kinds.set(key, { ...kind, size: kind.size + Math.abs(numberOf(group, given, wishes)) });
  }
  return [...kinds.values()];
}
/** The order of a choice and of numbers is the field's own. Others have none. */
function placeOf(field: FieldLike | undefined, value: unknown): number {
  if (value === undefined || value === null) return Infinity;
  const at = field?.options?.indexOf(String(value)) ?? -1;
  return typeof value === "number" ? value : at < 0 ? Infinity : at;
}
const numberOf = (group: Group, { sum }: Given, { value = sum[0] ?? "count" }: Wishes): number =>
  Number(group[value] ?? 0);
const bySize = (a: Slot & { size: number }, b: Slot & { size: number }): number => b.size - a.size;
const inOrder =
  (language: string) =>
  (a: Kind, b: Kind): number =>
    Number(a.key === NONE) - Number(b.key === NONE) ||
    (a.place === b.place ? a.label.localeCompare(b.label, language) : a.place - b.place);

/** The biggest ones, and who belongs to the others. */
function biggest(kinds: readonly Kind[], most: number): Set<string> {
  if (kinds.length <= most) return new Set(kinds.map(({ key }) => key));
  return new Set(
    [...kinds]
      .toSorted(bySize)
      .slice(0, most - 1)
      .map(({ key }) => key),
  );
}

const fieldOf = ({ of }: Given, name: string): FieldLike | undefined =>
  of.fields?.find((one) => one.name === name);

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
  const empty = seriesOf(given, wishes);
  const series = empty.map((one) => ({ ...one, values: slots.map(() => 0) }));
  const [first = "", second] = given.by.map((one) => one.split(":")[0]!);
  const at = new Map(slots.map(({ key }, place) => [key, place]));
  const of = new Map(series.map((one) => [one.key, one]));
  for (const group of given.groups as readonly Group[]) {
    const place = at.get(keyOf(group[first])) ?? at.get(OTHER);
    const one = of.get(second ? keyOf(group[second]) : "") ?? of.get(OTHER);
    if (place === undefined || !one) continue;
    one.values[place] = one.values[place]! + numberOf(group, given, wishes);
  }
  return { slots, series, isTime };
}

/** How high each stack goes, up and down. */
export const stacksOf = ({ slots, series }: Shape): number[] =>
  slots.flatMap((_, at) => {
    const values = series.map((one) => one.values[at]!);
    return [sumOf(values.filter((one) => one > 0)), sumOf(values.filter((one) => one < 0))];
  });

/** Round numbers from the lowest to the highest, and nothing among them. */
export function ticksOf(values: readonly number[], isWhole = false): number[] {
  const [low, high] = [Math.min(0, ...values), Math.max(0, ...values)];
  const rough = (high - low || 1) / 5;
  const size = 10 ** Math.floor(Math.log10(rough));
  const round = [1, 2, 5, 10].find((one) => one * size >= rough * 0.999)! * size;
  const step = Math.max(round, isWhole || high === low ? 1 : 0);
  // A hair of a difference comes from how computers add.
  const from = Math.floor(low / step + 1e-9);
  const to = high === low ? 1 : Math.ceil(high / step - 1e-9);
  return Array.from({ length: to - from + 1 }, (_, at) =>
    Number(((from + at) * step).toPrecision(12)),
  );
}
