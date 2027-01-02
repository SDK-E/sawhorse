import type { ReactNode } from "react";
import { SawhorseError, type AddOn } from "sawhorse";
import { house, toPdf, type Looks, type PdfOptions } from "./to-pdf.tsx";
import { writerFor, type Writer } from "./writer.ts";

/** A paper that is made from a record. */
export interface PaperOptions<R> extends Omit<PdfOptions, "title"> {
  /** The end of its address: `/api/pdf/invoice/<id>`. */
  name: string;
  /** Brings what it is made from: `(id) => invoice.get(id, { with: { lines: line } })`. Who may not read that gets no paper. */
  of: (id: string) => Promise<R>;
  /** What the file is called, and the window it opens in: `` (one) => `Invoice ${one.number}` ``. */
  title: (one: R) => string;
  /** Where its clock stands: `"Europe/Paris"`. Left out: UTC. */
  zone?: string;
  /** The paper itself. `write` writes money and days in its language. */
  draw: (one: R, write: Writer) => ReactNode;
}
/** What `paper()` gives. */
export interface Paper {
  name: string;
  /** The file of this record. In an action, a job or a workflow: to keep it, or to send it. */
  make: (id: string) => Promise<{ title: string; content: Uint8Array }>;
}

/** Describes a paper, such as an invoice, a ticket or a certificate. It stands in `papers` of `pdf()`. */
export function paper<R>({ name, of, title, zone, draw, ...look }: PaperOptions<R>): Paper {
  const make = async (id: string) => {
    const one = await of(id);
    const said = title(one);
    const content = await toPdf(draw(one, writerFor(look.language, zone)), {
      ...look,
      title: said,
    });
    return { title: said, content };
  };
  return { name, make };
}

/** In a header only plain letters are safe. The true name stands behind them, for every browser of today. */
function named(title: string): string {
  const plain = title.replace(/[^\w .()-]/g, "_");
  return `filename="${plain}.pdf"; filename*=UTF-8''${encodeURIComponent(title)}.pdf`;
}

/** Who asks. The key of a program gets in only with one of these names. */
type WhoAsks = (
  ...may: string[]
) => ReturnType<Parameters<NonNullable<Awaited<ReturnType<AddOn["begin"]>>["answer"]>>[1]>;

/** The papers of a project, and how all of them look. */
export interface PdfAddOnOptions extends Looks {
  papers?: readonly Paper[];
}
/** Papers of a project, each at `/api/pdf/<name>/<id>`, for who may read what it is made from. Behind it `?download` saves it instead of showing it. */
export function pdf({ papers = [], ...looks }: PdfAddOnOptions = {}): AddOn {
  return {
    name: "pdf",
    begin: ({ machine, url }) => {
      Object.assign(house, { url, ...looks });
      return {
        async answer(request, whoAsks: WhoAsks) {
          const at = new URL(request.url);
          const [, name, id] = /\/([\w-]+)\/([\w-]+?)(?:\.pdf)?$/.exec(at.pathname) ?? [];
          const made = papers.find((one) => one.name === name);
          if (request.method !== "GET" || !made || !id)
            throw new SawhorseError("not_found", "There is no such paper.");
          const by = await whoAsks(`pdf-${name}`);
          if (by.actions && !by.actions.includes(`pdf-${name}`))
            throw new SawhorseError("forbidden", `This key is not for pdf-${name}.`);
          const { title, content } = await machine.read(by, () => made.make(id));
          const how = at.searchParams.has("download") ? "attachment" : "inline";
          return new Response(content as Uint8Array<ArrayBuffer>, {
            headers: {
              "content-type": "application/pdf",
              "content-disposition": `${how}; ${named(title)}`,
              "cache-control": "private, no-store",
            },
          });
        },
      };
    },
  };
}
