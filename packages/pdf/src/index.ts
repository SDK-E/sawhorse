// The door: what others may use. One line each, with two kinds of project that need it.
export { paper } from "./paper.ts"; // for: invoicing, event
export { pdf } from "./paper.ts"; // for: invoicing, event
export { toPdf } from "./to-pdf.tsx"; // for: report, invoicing
export { writerFor } from "./writer.ts"; // for: invoicing, report
export type { Attached, PdfOptions } from "./to-pdf.tsx"; // for: invoicing, report
export type { Paper, PaperOptions, PdfAddOnOptions } from "./paper.ts"; // for: invoicing, event
export type { Writer } from "./writer.ts"; // for: invoicing, report
