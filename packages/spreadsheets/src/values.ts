import { wordsOf, type Field } from "@sdk-e/sawhorse-core/part";
import type { Cell } from "./cells.ts";

/** How numbers and days are written in one column. Nobody says it, but its lines give it away. */
export interface Manner {
  /** 1.234,50 */
  comma: boolean;
  /** 31/12/2026 */
  dayFirst: boolean;
  /** Where the hours count: `Europe/Paris`. */
  zone: string;
}

const DAY = /^(\d{1,4})[./-](\d{1,2})[./-](\d{1,4})\.?(?:[ T,]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/;
const ISO = /^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:?\d{2})$/;

const usual = (language: string) => {
  const day = new Intl.DateTimeFormat(language).formatToParts().map(({ type }) => type);
  return {
    comma: new Intl.NumberFormat(language).formatToParts(1.5)[1]!.value === ",",
    dayFirst: day.indexOf("day") < day.indexOf("month"),
  };
};

/** What the lines of a column say together: one 31/12 is enough to know that 01/02 is the first of February. */
export function mannerOf(column: readonly Cell[], language: string, zone: string): Manner {
  const texts = column.filter((one) => typeof one === "string").map((one) => one.trim());
  const first = (judge: (one: string) => boolean | undefined) =>
    texts.map(judge).find((one) => one !== undefined);
  const comma = first((one) => {
    const [point, mark] = [one.lastIndexOf("."), one.lastIndexOf(",")];
    if (point >= 0 && mark >= 0) return mark > point;
    // "1.234" alone can be both. "1,5" and "12.50" can't.
    if (mark >= 0 && !/^\D*\d{1,3}(,\d{3})+\D*$/.test(one)) return true;
    if (point >= 0 && !/^\D*\d{1,3}(\.\d{3})+\D*$/.test(one)) return false;
    return undefined;
  });
  const dayFirst = first((one) => {
    const [, a = "", b = ""] = DAY.exec(one) ?? [];
    if (a.length > 2) return undefined;
    if (Number(a) > 12) return true;
    return Number(b) > 12 ? false : undefined;
  });
  const { comma: theirs, dayFirst: day } = usual(language);
  const dotted = texts.some((one) => /^\d{1,2}\.\d{1,2}\.\d/.test(one));
  return { comma: comma ?? theirs, dayFirst: dayFirst ?? (dotted || day), zone };
}

function numberOf(text: string, { comma }: Manner): number | string {
  const bare = text.replace(/[\s'’\p{Sc}]|^[A-Z]{3}|[A-Z]{3}$/gu, "").replace(/^\((.*)\)$/, "-$1");
  const plain = comma ? bare.replaceAll(".", "").replace(",", ".") : bare.replaceAll(",", "");
  return /^[+-]?\d+(\.\d+)?$/.test(plain) ? Number(plain) : text;
}

const two = (one: string | number): string => String(one).padStart(2, "0");
const yearOf = (text: string): string =>
  text.length > 2 ? text : String(Number(text) + (Number(text) > 50 ? 1900 : 2000));
/** `2026-12-31T18:30:00`, without saying where. */
function momentOf(cell: Cell, { dayFirst }: Manner): string | undefined {
  // Excel doesn't know of places either: what stands there is the hour that was meant.
  if (cell instanceof Date) return cell.toISOString().slice(0, 19);
  const [, a = "", b = "", c = "", hour = "0", minute = "0", second = "0"] =
    DAY.exec(String(cell)) ?? [];
  if (!a) return undefined;
  const [day, month] = dayFirst ? [a, b] : [b, a];
  const date =
    a.length > 2 ? [a, two(b), two(c)] : [yearOf(c).padStart(4, "0"), two(month), two(day)];
  return `${date.join("-")}T${two(hour)}:${two(minute)}:${two(second)}`;
}

/** The moment at which a clock there shows this. */
export function inZone(moment: string, zone: string): string {
  const shown = (at: number) =>
    Date.parse(`${new Date(at).toLocaleString("sv", { timeZone: zone }).replace(" ", "T")}Z`);
  const wanted = Date.parse(`${moment}Z`);
  // Twice, because the night the clocks change lies between the two sometimes.
  const near = wanted - (shown(wanted) - wanted);
  return new Date(near - (shown(near) - wanted)).toISOString();
}

const YES = new Set("true yes y 1 x ✓ ok ja j oui o vrai wahr si sí s verdadero نعم".split(" "));
const NO = new Set("false no n 0 - nein non faux falsch falso لا".split(" "));
/** Without capitals, accents and what stands between words. */
export const simple = (text: string): string =>
  text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}]/gu, "")
    .toLowerCase();

/** The ids behind what people call the records of a model. Two of the same name: then it can't be known. */
export type Names = ReadonlyMap<string, string | null>;
export class Mistake extends Error {}

type Turn = (cell: NonNullable<Cell>, field: Field, manner: Manner, names?: Names) => unknown;
const asText = (cell: Cell): string =>
  cell instanceof Date ? cell.toISOString().replace(/T00:00:00.*$/, "") : String(cell);
const day: Turn = (cell, _, manner) => momentOf(cell, manner)?.slice(0, 10) ?? cell;
const TURNS: Partial<Record<Field["type"], Turn>> = {
  number: (cell, _, manner) => (typeof cell === "string" ? numberOf(cell, manner) : cell),
  money: (cell, _, manner) => (typeof cell === "string" ? numberOf(cell, manner) : cell),
  date: day,
  time: (cell, _, manner) => {
    if (typeof cell === "string" && ISO.test(cell)) return cell;
    const moment = momentOf(cell, manner);
    return moment && !Number.isNaN(Date.parse(`${moment}Z`)) ? inZone(moment, manner.zone) : cell;
  },
  clock: (cell) =>
    cell instanceof Date
      ? cell.toISOString().slice(11, 16)
      : String(cell)
          .replace(/^(\d):/, "0$1:")
          .replace(/^(\d\d:\d\d):\d\d$/, "$1"),
  boolean: (cell) => {
    const said = String(cell).trim().toLowerCase();
    if (YES.has(said)) return true;
    return NO.has(said) ? false : cell;
  },
  choice: (cell, { options = [] }) => {
    const said = simple(String(cell));
    return options.find((one) => [one, wordsOf(one)].some((it) => simple(it) === said)) ?? cell;
  },
  link: (cell, { link = "" }, _, names) => {
    const found = names?.get(simple(String(cell)));
    if (found) return found;
    if (found === null) throw new Mistake(`There are several called "${cell}".`);
    throw new Mistake(`There is no ${link} called "${cell}".`);
  },
  list: (cell, { fields = [] }, manner) =>
    asText(cell)
      .split(/\s*[;,\n]\s*/)
      .filter(Boolean)
      .map((one) => valueOf(one, fields[0]!, manner)),
};

/** What can't come out of a cell. */
export const isSheetless = ({ type, fields = [] }: Field): boolean =>
  ["file", "image", "other"].includes(type) || (type === "list" && fields[0]?.type === "other");

/** A cell as its field wants it. What can't be understood stays as it is, and the field says what is wrong with it. */
export function valueOf(cell: Cell, field: Field, manner: Manner, names?: Names): unknown {
  if (cell === null || cell === "") return undefined;
  return (TURNS[field.type] ?? asText)(cell, field, manner, names);
}
