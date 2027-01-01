import type { Field } from "@sdk-e/sawhorse-core/part";
import Papa from "papaparse";
import { SawhorseError, type Model } from "sawhorse";
import writeSheet, { type Cell } from "write-excel-file/node";
import { isSheetless } from "./values.ts";

/** One column of a file: what stands above it, and a field or a rule for what stands in it. */
export interface SheetColumn {
  label: string;
  value: (row: never) => unknown;
}
/** What to write, and how. */
export interface SheetOptions {
  /** Whose fields are the columns, when the rows are records: a model. */
  of?: Model;
  /** Which, and in which order: the names of fields, or columns of your own. Left out: all fields. */
  columns?: readonly (string | SheetColumn)[];
  /** Where hours are told from: `"Europe/Paris"`. Left out: UTC. */
  zone?: string | undefined;
}
type Row = Readonly<Record<string, unknown>> & { names?: Readonly<Record<string, string>> };
interface Column {
  label: string;
  type: string;
  value: (row: Row) => unknown;
}

const ADDED: readonly Field[] = [
  { name: "created", label: "Created", type: "time", optional: false },
  { name: "owner", label: "Owner", type: "person", optional: true },
  { name: "id", label: "Id", type: "text", optional: false },
];
function columnsOf(rows: readonly Row[], { of, columns }: SheetOptions): Column[] {
  const fields = of?.fields ?? [];
  const wanted =
    columns ??
    (of
      ? fields.filter((one) => !isSheetless(one)).map(({ name }) => name)
      : Object.keys(rows[0] ?? {}));
  return wanted.map((one) => {
    if (typeof one === "object") return { ...one, type: "" } as Column;
    const field = [...fields, ...ADDED].find(({ name }) => name === one);
    if (of && !field) throw new SawhorseError("invalid_input", `${of.name} has no field "${one}".`);
    const { label = one, type = "", currency = "" } = field ?? {};
    const value = (row: Row) => (type === "link" ? row.names?.[one] : row[one]);
    return { label: /^[A-Z]{3}$/.test(currency) ? `${label} (${currency})` : label, type, value };
  });
}

/** The day and hour a clock shows there, as `2026-12-31 18:30`. */
const shownAt = (moment: unknown, zone: string): string =>
  new Date(String(moment)).toLocaleString("sv", { timeZone: zone }).slice(0, 16);
/** What a file of Excel can't hold at all. */
// oxlint-disable-next-line no-control-regex -- these are what has to go
const BROKEN = /[\0-\x08\x0b\x0c\x0e-\x1f]/g;
const textOf = (value: unknown): string =>
  (Array.isArray(value)
    ? value.map((one) => (typeof one === "object" ? JSON.stringify(one) : String(one))).join("; ")
    : typeof value === "object"
      ? JSON.stringify(value)
      : String(value)
  ).replace(BROKEN, "");

function cellOf(value: unknown, type: string, zone: string): Cell | null {
  if (value === undefined || value === null || value === "") return null;
  if (type === "date" && !Number.isNaN(Date.parse(String(value))))
    return { value: new Date(String(value)), type: Date, format: "yyyy-mm-dd" };
  if (type === "time" || value instanceof Date)
    return {
      value: new Date(`${shownAt(value, zone).replace(" ", "T")}Z`),
      type: Date,
      format: "yyyy-mm-dd hh:mm",
    };
  if (typeof value === "number")
    return { value, type: Number, ...(type === "money" && { format: "#,##0.00" }) };
  if (typeof value === "boolean") return { value, type: Boolean };
  // Said to be a text, so "=1+1" stays one. Excel takes no longer ones.
  return { value: textOf(value).slice(0, 32_767), type: String };
}

/** Rows as an Excel file, to send with a mail or to keep: records of a model, or what came out of `sql`. */
export async function toExcel(
  rows: readonly object[],
  options: SheetOptions = {},
): Promise<Uint8Array<ArrayBuffer>> {
  const { zone = "UTC" } = options;
  const columns = columnsOf(rows as Row[], options);
  const head = columns.map(
    ({ label }) => ({ value: label, type: String, fontWeight: "bold" }) as const,
  );
  const lines = (rows as Row[]).map((row) =>
    columns.map(({ value, type }) => cellOf(value(row), type, zone)),
  );
  const widths = columns.map(({ label, type }) => ({
    width: Math.max(label.length + 2, ["text", "longText", "link"].includes(type) ? 24 : 16),
  }));
  const file = writeSheet([head, ...lines], { columns: widths, stickyRowsCount: 1 });
  return new Uint8Array(await file.toBuffer());
}

/** Rows as a CSV file. A text that Excel would take for a formula gets a `'` in front. */
export function toCsv(rows: readonly object[], options: SheetOptions = {}): string {
  const { zone = "UTC" } = options;
  const columns = columnsOf(rows as Row[], options);
  const lines = (rows as Row[]).map((row) =>
    columns.map(({ value, type }) => {
      const one = value(row);
      if (one === undefined || one === null) return "";
      if (type === "time" || one instanceof Date) return shownAt(one, zone);
      return typeof one === "number" ? one : textOf(one);
    }),
  );
  // The mark in front tells Excel which alphabet this is.
  return `\uFEFF${Papa.unparse([columns.map(({ label }) => label), ...lines], { escapeFormulae: true })}\r\n`;
}
