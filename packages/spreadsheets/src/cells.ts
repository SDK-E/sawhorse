import { unzipSync } from "fflate";
import Papa from "papaparse";
import { readSheet } from "read-excel-file/universal-single-thread";
import { SawhorseError } from "sawhorse";

/** What stands in one place of a sheet. */
export type Cell = string | number | boolean | Date | null;

const wrong = (words: string): Error => new SawhorseError("invalid_input", words);
const begins = (bytes: Uint8Array, ...with_: number[]): boolean =>
  with_.every((one, at) => bytes[at] === one);

/** How much a file may hold once it is unpacked. A small one can be made to fill all memory. */
const MOST = 200_000_000;
function mustFit(bytes: Uint8Array<ArrayBuffer>): void {
  let size = 0;
  unzipSync(bytes, { filter: ({ originalSize }) => ((size += originalSize), false) });
  if (size > MOST) throw wrong("This file is too big.");
}

/** Every line of the first sheet of an Excel file, or of a CSV file, whatever stands between its columns and however it was saved. */
export async function readSpreadsheet(bytes: Uint8Array<ArrayBuffer>): Promise<Cell[][]> {
  if (begins(bytes, 0xd0, 0xcf, 0x11, 0xe0))
    throw wrong("This is an Excel file of the old kind. Save it as .xlsx first.");
  if (!begins(bytes, 0x50, 0x4b)) return linesOf(textOf(bytes));
  try {
    mustFit(bytes);
    return (await readSheet(new Blob([bytes]))) as Cell[][];
  } catch (error) {
    if (SawhorseError.is(error)) throw error;
    throw wrong("This is no Excel file that can be read.");
  }
}

/** Excel saves CSV in the old alphabet of its country. Nothing says so, but then it isn't valid as the new one. */
function textOf(bytes: Uint8Array<ArrayBuffer>): string {
  if (bytes.includes(0) && !begins(bytes, 0xff, 0xfe)) throw wrong("This is no spreadsheet.");
  try {
    return new TextDecoder(begins(bytes, 0xff, 0xfe) ? "utf-16le" : "utf-8", {
      fatal: true,
    }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

/** The mark that keeps Excel from taking a text for a formula. */
const MARKED = /^'(?=[=+\-@\t\r])/;
/** What stands between the columns: the sign that is most in the first line. Further down `1,5` would count too. */
function between(text: string): string {
  const [first = ""] = text
    .replace(/"[^"]*"/g, "")
    .trimStart()
    .split(/\r?\n/, 1);
  const often = (sign: string) => first.split(sign).length;
  return [",", ";", "\t", "|"].reduce((a, b) => (often(b) > often(a) ? b : a));
}
function linesOf(said: string): Cell[][] {
  const text = said.replace(/^sep=(.)\r?\n/i, "").replace(/[\r\n]+$/, "");
  const { data } = Papa.parse<string[]>(text, { delimiter: between(text) });
  return data.map((line) => line.map((one) => one.replace(MARKED, "").trim() || null));
}
