import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { basename, extname, resolve } from "node:path";
import {
  asProject,
  field,
  job,
  model,
  sql,
  storage,
  type Action,
  type Model,
  type z,
} from "sawhorse";
import { tableOf } from "./find.ts";

type Of = Pick<Model, "name" | "fields">;
/** `folder`: seen from the project it belongs to. Markdown, text and PDF count, in folders inside it too. `read` says who may, left out: everybody. `of`: what people upload to the records of a model. Whoever may read the record finds what its files say. */
export type DocumentsOptions = (
  | { folder: string; read?: Parameters<typeof model>[0]["read"] }
  | { of: Of }
) & { name: string };
/** `file` is its path or the record it hangs on, `part` the heading or the page in it, `mark` which file it was when it was read. */
type Fields = Record<"title" | "text" | "file" | "part" | "mark", z.ZodString>;
const short = field.text();
const fields: Fields = {
  title: short,
  text: field.longText(),
  file: short,
  part: short,
  mark: short,
};
type Pieces = Model<Fields>;
/** How each of them is brought up to date. It says whether that was all. */
const known = new Map<string, () => Promise<boolean>>();

/** Documents in pieces that are found like records: `finder({ in: [handbook] })`. An uploaded file is there within a minute. */
export function documents(options: DocumentsOptions): Pieces {
  // PostgreSQL asks for the record each time, as whoever searches: a file that was taken away is gone at once.
  const read = "of" in options ? (`sql:${heldBy(options.of)}` as const) : options.read;
  const made = model({
    name: options.name,
    fields,
    read: read ?? "everybody",
    write: "sql:false",
    search: ["title", "text"],
  });
  // A folder goes along when a project is built. Whoever puts projects together says where its own is.
  if ("folder" in options) Object.assign(made, { folder: options.folder });
  // Others wrote what people upload: an agent that read one asks a person before anything leaves.
  for (const one of Object.values(made.tools)) Object.assign(one, { untrusted: "of" in options });
  known.set(options.name, () =>
    "of" in options ? ofRecords(made, options.of) : ofFolder(made, options.folder),
  );
  return made;
}

/** Brings the pieces up to date with the files, where there are any. */
export const reading = (): Action[] => (known.size > 0 ? [bringing] : []);
const bringing: Action = job({
  name: "search-documents",
  schedule: "* * * * *",
  execute: () =>
    asProject(async () => {
      // Of several programs one does it, and the others find it done.
      await sql("select pg_advisory_xact_lock(hashtext('search-documents'))");
      for (const [name, bring] of known) if (await bring()) known.delete(name);
    }),
});

const quoted = (name: string): string => `"${tableOf(name)}"`;
/** Where files stand in a field: in itself, in the lines of a list, in the parts of a group. */
const placesIn = ({ type, link, fields: inner = [] }: Of["fields"][number], at = "$"): string[] =>
  link === "stored-file"
    ? [at]
    : inner.flatMap((one) => placesIn(one, type === "list" ? `${at}[*]` : `${at}."${one.name}"`));
/** The files of the record r. */
const filesIn = ({ fields: all }: Of): string =>
  all
    .flatMap((one) =>
      placesIn(one).map((at) =>
        at === "$"
          ? `select r."${one.name}" as id`
          : `select jsonb_path_query(r."${one.name}", '${at}') #>> '{}'`,
      ),
    )
    .join(" union ");
/** The record still has this file, and the file is still there. */
const heldBy = (of: Of): string =>
  `exists (select from ${quoted(of.name)} r where r.id = file and mark in (${filesIn(of)})) and exists (select from stored_file f where f.id = mark)`;

async function ofRecords(made: Pieces, of: Of): Promise<boolean> {
  const table = quoted(made.name);
  await sql(`delete from ${table} where not (${heldBy(of)})`);
  const fresh = await sql<{ id: string; owner: string | null; mark: string }>(
    `select r.id, r.owner, f.id as mark from ${quoted(of.name)} r cross join lateral (${filesIn(of)}) its join stored_file f on f.id = its.id
     where f.type is not null and not exists (select from ${table} p where p.file = r.id and p.mark = f.id) limit 20`,
  );
  for (const { id, owner, mark } of fresh) {
    const { name, content } = await storage.get(mark);
    const pieces = await piecesOf(name, await content.bytes()).catch((): Piece[] => []);
    // One that can't be read, such as a picture, is found by its name.
    if (pieces.length === 0) pieces.push({ title: name, part: "", text: "" });
    // With the owner of the record: `forget` takes these too.
    for (const one of pieces)
      await made.create({ ...one, file: id, mark, ...(owner && { owner }) });
  }
  return false;
}

async function ofFolder(made: Pieces & { home?: string }, folder: string): Promise<boolean> {
  // Throws when the folder isn't there: left behind when it went live, it would empty the search.
  const files = readdirSync(resolve(made.home ?? "", folder), { recursive: true, encoding: "utf8" })
    .filter((file) => /\.(mdx?|txt|pdf)$/i.test(file))
    .map((file) => {
      const bytes = readFileSync(resolve(made.home ?? "", folder, file));
      return { file, bytes, mark: createHash("sha256").update(file).update(bytes).digest("hex") };
    });
  const table = quoted(made.name);
  await sql(`delete from ${table} where mark <> all($1)`, [files.map(({ mark }) => mark)]);
  const kept = await sql<{ mark: string }>(`select distinct mark from ${table}`);
  for (const { file, bytes, mark } of files)
    if (!kept.some((one) => one.mark === mark))
      for (const one of await piecesOf(file, bytes)) await made.create({ ...one, file, mark });
  return true;
}

/** So long a piece is at most: enough to answer from, and short enough to read six of them. */
const MOST = 1500;
type Piece = { title: string; part: string; text: string };

async function piecesOf(file: string, bytes: Uint8Array): Promise<Piece[]> {
  const title = basename(file, extname(file));
  // What isn't text at all stops here.
  if (!/\.pdf$/i.test(file))
    return ofText(title, new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  const pieces: Piece[] = [];
  const { text } = await (await import("unpdf")).extractText(new Uint8Array(bytes));
  for (const [at, page] of text.entries())
    add(pieces, { title, part: `page=${at + 1}`, text: page });
  return pieces;
}

/** Under each heading a piece, called by all the headings it stands under. Tables and code stay whole. */
async function ofText(name: string, all: string): Promise<Piece[]> {
  const pieces: Piece[] = [];
  const { lexer } = await import("marked");
  const above: string[] = [];
  let part = "";
  for (const token of lexer(all.replace(/^---\r?\n.*?\r?\n---\r?\n/s, ""))) {
    if (token.type !== "heading") {
      add(pieces, { title: above.filter(Boolean).join(" › ") || name, part, text: token.raw });
      continue;
    }
    above.length = token.depth - 1;
    above.push(token.text);
    // As a page made of Markdown calls it.
    part = token.text
      .toLowerCase()
      .replace(/[^\p{L}\d]+/gu, "-")
      .replace(/^-|-$/g, "");
  }
  return pieces;
}

/** To the last piece while it stands at the same place and there is room, else as a new one. */
function add(pieces: Piece[], { title, part, text }: Piece): void {
  // PostgreSQL takes every letter but this one.
  for (const some of text.replaceAll("\0", "").match(/[^]{1,1500}(?=\s|$)|[^]{1,1500}/g) ?? []) {
    const last = pieces.at(-1);
    if (last?.title === title && last.part === part && last.text.length + some.length <= MOST)
      last.text += some;
    else if (some.trim()) pieces.push({ title, part, text: some.trimStart() });
  }
}
