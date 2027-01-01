import type { Field } from "@sdk-e/sawhorse-core/part";
import type { Action, Model } from "sawhorse";
import type { Cell } from "./cells.ts";
import {
  isSheetless,
  mannerOf,
  Mistake,
  simple,
  valueOf,
  type Manner,
  type Names,
} from "./values.ts";

/** What is wrong with one line, and where. */
export interface WrongLine {
  line: number;
  field?: string;
  message: string;
}
/** One mistake, and all lines that have it: a wrong name stands there fifty times, and is repaired once. */
export interface Wrong extends Omit<WrongLine, "line"> {
  lines: number[];
}
export const together = (wrong: readonly WrongLine[]): Wrong[] =>
  [...Map.groupBy(wrong, ({ field, message }) => `${field}: ${message}`).values()].map((same) => {
    const { line: _, ...rest } = same[0]!;
    return { ...rest, lines: [...new Set(same.map(({ line }) => line))] };
  });
/** What a file says, before anything of it is kept. */
export interface Checked {
  /** What stands above its columns. */
  columns: string[];
  /** The fields, each with the column it is taken from. */
  fields: (Pick<Field, "name" | "label" | "optional"> & { column: number | null })[];
  /** What stands in each column, as an example. */
  examples: string[];
  lines: number;
  right: { line: number; input: Record<string, unknown> }[];
  wrong: WrongLine[];
}
interface Given {
  cells: Cell[][];
  action: Action;
  fields: readonly Field[];
  /** Which column each field is taken from, when somebody said so. */
  chosen?: Readonly<Record<string, number | null>> | undefined;
  language: string;
  zone: string;
  namesOf: (model: string) => Promise<Names>;
}

/** The names of what this person may see of a model. */
export async function namesIn(model: Model): Promise<Names> {
  const names = new Map<string, string | null>();
  const rows = (await model.list({ names: true, limit: Infinity })) as unknown as {
    id: string;
    names: { id?: string | null };
  }[];
  for (const { id, names: said } of rows) {
    const name = simple(said.id ?? "");
    if (name) names.set(name, names.has(name) ? null : id);
  }
  return names;
}

const isEmpty = (line: readonly Cell[]): boolean => line.every((one) => one === null || one === "");

/** A heading is a field when it says its label or its name: `E-Mail`, `email`, `Price (EUR)`. */
function columnFor({ name, label }: Field, headings: readonly string[]): number | null {
  const wanted = [name, label].map(simple);
  const at = (read: (heading: string) => string) =>
    headings.findIndex((one) => one && wanted.includes(simple(read(one))));
  const [whole, bare] = [at((one) => one), at((one) => one.replace(/\(.*\)/, ""))];
  if (whole >= 0) return whole;
  return bare >= 0 ? bare : null;
}

interface Taken {
  field: Field;
  column: number;
  manner: Manner;
  names: Names | undefined;
}
/** One line as the fields want it, and what can't be understood of it. */
function inputOf(line: number, cells: readonly Cell[], taken: readonly Taken[]) {
  const input: Record<string, unknown> = {};
  const missed: WrongLine[] = [];
  for (const { field, column, manner, names } of taken)
    try {
      const value = valueOf(cells[column] ?? null, field, manner, names);
      if (value !== undefined) input[field.name] = value;
    } catch (error) {
      if (!(error instanceof Mistake)) throw error;
      missed.push({ line, field: field.label, message: error.message });
    }
  return { input, missed };
}
interface Issues {
  issues?: readonly { message: string; path?: readonly (PropertyKey | { key: PropertyKey })[] }[];
}
/** What the action's own rules say of it. */
async function issuesOf({ action, fields }: Given, line: number, input: unknown) {
  const { issues = [] } = ((await action.inputSchema?.["~standard"].validate(input)) ??
    {}) as Issues;
  return issues.map(({ path, message }): WrongLine => {
    const first = path?.[0];
    const name = typeof first === "object" ? first.key : first;
    const label = fields.find((field) => field.name === name)?.label;
    return { line, ...(label && { field: label }), message };
  });
}

/** The lines under the headings that say something, numbered as in the file. */
const linesUnder = (cells: readonly Cell[][], top: number) =>
  cells
    .map((line, at) => ({ line: at + 1, cells: line }))
    .slice(top + 1)
    .filter((one) => !isEmpty(one.cells));

/** Reads each line as the action wants it, and asks the action's own rules whether it is right. */
export async function check(given: Given): Promise<Checked> {
  const { cells, chosen, language, zone, namesOf } = given;
  const top = Math.max(
    0,
    cells.findIndex((line) => !isEmpty(line)),
  );
  const columns = (cells[top] ?? []).map((one) => String(one ?? "").trim());
  const body = linesUnder(cells, top);
  const fields = given.fields
    .filter((field) => !isSheetless(field))
    .map((field) => {
      const said = chosen?.[field.name];
      return { field, column: said === undefined ? columnFor(field, columns) : said };
    });
  const taken: Taken[] = [];
  for (const { field, column } of fields)
    if (column !== null) {
      const manner = mannerOf(
        body.map((one) => one.cells[column] ?? null),
        language,
        zone,
      );
      const names = field.type === "link" ? await namesOf(field.link!) : undefined;
      taken.push({ field, column, manner, names });
    }
  const right: Checked["right"] = [];
  const wrong: WrongLine[] = [];
  for (const { line, cells: one } of body) {
    const { input, missed } = inputOf(line, one, taken);
    const found = missed.length > 0 ? missed : await issuesOf(given, line, input);
    if (found.length > 0) wrong.push(...found);
    else right.push({ line, input });
  }
  const example = (at: number) => String(body.find((one) => one.cells[at])?.cells[at] ?? "");
  return {
    columns,
    fields: fields.map(({ field: { name, label, optional }, column }) => ({
      name,
      label,
      optional,
      column,
    })),
    examples: columns.map((_, at) => example(at).slice(0, 60)),
    lines: body.length,
    right,
    wrong,
  };
}
