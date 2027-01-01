// The door: what others may use. One line each, with two kinds of project that need it.
export { spreadsheets } from "./spreadsheets.ts"; // for: customer list, online shop
export { readSpreadsheet } from "./cells.ts"; // for: data pipeline, invoicing
export { toCsv } from "./write.ts"; // for: report, online shop
export { toExcel } from "./write.ts"; // for: report, invoicing
export type { Cell } from "./cells.ts"; // for: data pipeline, invoicing
export type { SheetColumn, SheetOptions } from "./write.ts"; // for: report, online shop
export type { SpreadsheetOptions } from "./spreadsheets.ts"; // for: customer list, online shop
