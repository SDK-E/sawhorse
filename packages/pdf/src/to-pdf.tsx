import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ourFonts, picturesIn, publicFile } from "./beside.ts";
import { draw } from "./draw.ts";
import { LOOK } from "./look.ts";

/** A file inside the PDF, such as the lines of an invoice for another program. */
export interface Attached {
  name: string;
  content: Uint8Array | string;
  /** `"text/xml"`. */
  type: string;
  /** What it is, in a few words. */
  says: string;
}
/** How papers look. In the configuration for all, in a paper for that one. */
export interface Looks {
  /** Left out: A4. Your own in millimetres. */
  size?: "a3" | "a4" | "a5" | "letter" | "legal" | { width: number; height: number };
  landscape?: boolean;
  /** Around the page, in millimetres. Left out: 20. */
  margin?: number;
  /** CSS, on top of the plain look a paper has. */
  css?: string;
  /** Letters of your own, in the folder `public`, by the name you give them: `{ Brand: ["/fonts/brand.woff2", "/fonts/brand-bold.woff2"] }`. The first is used for everything, and the next ones for letters that it doesn't have. */
  fonts?: Readonly<Record<string, string | readonly string[]>>;
}
/** One document: what it is called, its language, and what stands around the pages. */
export interface PdfOptions extends Looks {
  /** What the document is called in the window of a reader. */
  title: string;
  /** Of its text, for hyphens and for who listens to it: `"fr"`. Left out: English. */
  language?: string;
  /** On top of every page. */
  header?: ReactNode;
  /** At the end of every page. Left out: the title and the number of the page, from the second one on. */
  footer?: ReactNode;
  /** To be kept for years: PDF/A-3, which carries all it needs. */
  archive?: boolean;
  attach?: readonly Attached[];
}

/** What the configuration says for all, and where links lead. */
export const house: Looks & { url: string } = { url: "" };

const MM = 96 / 25.4;
const sizeOf = (size: NonNullable<Looks["size"]>) =>
  typeof size === "string" ? size : { width: size.width * MM, height: size.height * MM };

/** As HTML. Links of the project get its whole address, because a paper leaves it. */
const htmlOf = (what: ReactNode): string =>
  renderToStaticMarkup(what).replace(/(<a\b[^>]*?\shref=")\/(?!\/)/g, `$1${house.url}/`);

/** The first page doesn't say that it is the first: most papers have only one. */
const NUMBERED = { pages: { first: { footer: "<i></i>" } } };
const numbered = (title: string): ReactNode => (
  <>
    <span>{title}</span>
    <span>
      <span className="pageNumber" /> / <span className="totalPages" />
    </span>
  </>
);

/** What both need: with it a file is complete for a reader, and for an archive. */
const aboutOf = ({ title, language = "en", archive, attach = [] }: PdfOptions) => {
  const now = new Date().toISOString().slice(0, 19);
  return {
    lang: language,
    metadata: { title, creationDate: now },
    outline: true,
    ...(archive && { pdfa: "3a" as const }),
    attachments: attach.map(({ name, content, type, says }) => ({
      name,
      data: content,
      mimeType: type,
      description: says,
    })),
  };
};

/** The first of these that has a letter draws it. */
const familyOf = (names: string[]): string =>
  `body { font-family: ${[...names, "Inter Variable"].map((one) => JSON.stringify(one)).join()}, sans-serif }`;

/** Makes a PDF of what one writes like a page: HTML and your own components, without anything that moves. */
export async function toPdf(content: ReactNode, options: PdfOptions): Promise<Uint8Array> {
  const { size = "a4", landscape = false, margin = 20, fonts = {} } = { ...house, ...options };
  const band = (what: ReactNode) =>
    what &&
    htmlOf(
      <div className="band" style={{ padding: `0 ${margin}mm` }}>
        {what}
      </div>,
    );
  const top = band(options.header);
  const end = band(options.footer === undefined ? numbered(options.title) : options.footer);
  const body = htmlOf(content);
  const own = Object.entries(fonts).flatMap(([name, files]) =>
    [files].flat().map((file) => ({ name, file: file as string })),
  );
  const brought = await Promise.all(
    own.map(async ({ name, file }) => ({ name, data: await publicFile(file) })),
  );
  return draw(body, {
    ...aboutOf(options),
    size: sizeOf(size),
    landscape,
    margin: margin * MM,
    ...(top && { header: top }),
    ...(end && { footer: end }),
    ...(options.footer === undefined && NUMBERED),
    fonts: [...brought, ...(await ourFonts())],
    images: await picturesIn([body, top, end].join("")),
    css: [LOOK, familyOf(Object.keys(fonts)), house.css ?? "", options.css ?? ""],
  });
}
