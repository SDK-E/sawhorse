import { SawhorseError, sql, tool, z, type Action, type Model } from "sawhorse";
import type { Engine } from "./engine.ts";
import { close, type Close, type MeaningModel } from "./meaning.ts";
import { understand, type Asked } from "./words.ts";

/** Where to look, and how much to give back. Nothing is needed. */
export interface FindOptions {
  /** Only in these models. Left out: in all that have `search`. */
  in?: readonly (string | Pick<Model, "name">)[];
  /** Left out: 20. */
  limit?: number;
  /** One of the words is enough, as for a question somebody asks. Left out: all of them. */
  any?: boolean;
  /** How much of its text comes along, in letters. Left out: 200. */
  length?: number;
}
/** A record that fits. */
export interface Found {
  model: string;
  /** What such a record is called: "Note". */
  kind: string;
  id: string;
  title: string;
  /** Of its text, the place where it fits. */
  text: string;
  /** The page that shows it, when the project named one. */
  address?: string;
}
/** A model that is searched, with the fields that count. The first is what a record is called. */
export interface Searched {
  model: Model;
  fields: readonly string[];
  page?: string | undefined;
}
let searched: ReadonlyMap<string, Searched> | undefined;
/** What else helps to find, beside the words in PostgreSQL. */
export interface Helpers {
  engine?: Engine | undefined;
  meaning?: MeaningModel | undefined;
}
let by: Helpers = {};
export function searchIn(all: ReadonlyMap<string, Searched>, helpers: Helpers = {}): void {
  searched = all;
  by = helpers;
}
export const tableOf = (name: string): string => name.replaceAll("-", "_");
type Row = { model: string; row: Record<string, unknown> & { id: string } };

function insideOf(only: FindOptions["in"]): Searched[] {
  if (!searched) throw new SawhorseError("not_configured", "Put search() into addOns first.");
  const names = only?.map((one) => (typeof one === "string" ? one : one.name));
  const strange = names?.find((name) => !searched!.has(name));
  if (strange) throw new SawhorseError("not_found", `"${strange}" has no search.`);
  return [...searched.values()].filter(({ model }) => !names || names.includes(model.name));
}

/**
 * All that fits these words and that whoever asks may read, the best first. Works inside `execute`.
 * The rows are joined as this person: PostgreSQL leaves out the others before anything is counted or cut off.
 */
export async function find(text: string, options: FindOptions = {}): Promise<Found[]> {
  const { limit = 20, any = false, length = 200 } = options;
  const models = insideOf(options.in);
  const inside = models.map(({ model }) => model.name);
  const asked = await understand(text);
  if (asked.words.length === 0 || inside.length === 0) return [];
  const most = Math.min(Math.max(1, Math.trunc(limit)), 100);
  const [hits, values] = (await byEngine(text, inside)) ?? byWords(asked, inside, !any);
  const each = inside.map((name) => {
    const table = tableOf(name);
    return `select '${name}' as model, hits.rank, to_jsonb(t) as row from hits join "${table}" t on t.id = hits.record where hits.model = '${table}'`;
  });
  const rows = await sql<Row>(
    `with hits as materialized (${hits})
     select model, row from (${each.join(" union all ")}) one order by rank desc, row->>'created' desc limit ${most}`,
    values,
  );
  const meant = await byMeaning(text, models, most);
  // Of a question most words say nothing: "is" and "my" stand everywhere. So it counts how much of it fits.
  const part = ({ row }: Row) => (any && by.meaning ? partOf(asked.words, textOf(row)) : 1);
  return together(
    rows.map((one) => ({ one, counts: part(one) })),
    meant.map((one) => ({ one, counts: 1 })),
  )
    .slice(0, most)
    .map((one) => foundOf(searched!.get(one.model)!, one, asked.words, length));
}

/** How much of what was asked stands there, from 0 to 1. A long word says more than a short one. */
function partOf(words: readonly string[], text: string): number {
  const plain = plainOf(text);
  return words.filter((word) => plain.includes(word)).join("").length / words.join("").length;
}

type Listed = { one: Row & Partial<Close>; counts: number };
/** What both found comes first, then in turn what one of them put in front. */
function together(...lists: readonly Listed[][]): Listed["one"][] {
  const all = new Map<string, Listed>();
  for (const list of lists)
    for (const [n, { one, counts }] of list.entries()) {
      const key = `${one.model} ${one.row.id}`;
      const had = all.get(key);
      all.set(key, { one: had?.one ?? one, counts: (had?.counts ?? 0) + counts / (20 + n) });
    }
  return [...all.values()].toSorted((a, b) => b.counts - a.counts).map(({ one }) => one);
}

async function byMeaning(text: string, inside: Searched[], limit: number): Promise<Close[]> {
  try {
    return by.meaning ? await close(by.meaning, text, inside, limit) : [];
  } catch (error) {
    console.warn(`What was asked isn't understood, only its words are searched: ${String(error)}`);
    return [];
  }
}

type Hits = [query: string, values: unknown[]];
const byWords = ({ exact, loose }: Asked, inside: string[], every: boolean): Hits => [
  "select * from search.hits($1, $2, $3, $4)",
  [exact, loose, inside.map(tableOf), every],
];
async function byEngine(text: string, inside: string[]): Promise<Hits | undefined> {
  try {
    const found = await by.engine?.find(text, inside, 1000);
    return (
      found && [
        "select model, record, -n as rank from unnest($1::text[], $2::text[]) with ordinality one (model, record, n)",
        [found.map(({ model }) => tableOf(model)), found.map(({ id }) => id)],
      ]
    );
  } catch (error) {
    console.warn(`The search engine doesn't answer, PostgreSQL does: ${String(error)}`);
    return undefined;
  }
}

const textOf = (value: unknown): string =>
  value !== null && typeof value === "object"
    ? Object.values(value).map(textOf).join(", ")
    : String(value ?? "");

/** Kinds of text that are kept as Markdown. */
const SIGNED = /^(formatted|illustrated)$/;
/** As a part of an address: a path stays a path. */
const inAddress = (value: unknown): string =>
  encodeURI(textOf(value)).replaceAll(/[?#]/g, encodeURIComponent);

/** A formatted text as it is read: without the signs for headings, lists, links and bold words. */
const readable = (text: string): string =>
  text
    .replaceAll(/!?\[([^\]]*)\]\([^()\s]*\)/g, "$1")
    .replaceAll(/^ *(?:#{1,6}|>|[-*+]|\d+\.) +/gm, "")
    .replaceAll(/(?<!\\)(?:\*\*|__|~~|`|(?<![\p{L}\d])[*_](?=\S)|(?<=\S)[*_](?![\p{L}\d]))/gu, "")
    .replaceAll(/\\(?=[^\w\s])/g, "");

export function titleAndText(
  row: Record<string, unknown>,
  { model, fields }: Pick<Searched, "model" | "fields">,
) {
  const signed = new Set(model.fields.map(({ name, type }) => SIGNED.test(type) && name));
  const [title = "", ...rest] = fields.map((name) =>
    signed.has(name) ? readable(textOf(row[name])) : textOf(row[name]),
  );
  return { title, text: rest.filter(Boolean).join("\n\n") };
}

function foundOf(
  { model, fields, page }: Searched,
  { row, from }: Row & Partial<Close>,
  words: readonly string[],
  length: number,
): Found {
  const { title, text } = titleAndText(row, { model, fields });
  return {
    model: model.name,
    kind: model.title,
    id: row.id,
    title: title.slice(0, 200),
    text: from === undefined ? around(text, words, length) : cut(text, from, length),
    ...(page && { address: page.replaceAll(/:(\w+)/g, (_, name: string) => inAddress(row[name])) }),
  };
}

const plainOf = (text: string): string =>
  text.normalize("NFD").replaceAll(/\p{M}/gu, "").toLowerCase();

/** The part of a long text where the words are: from the beginning of a line or a sentence on. */
function around(text: string, words: readonly string[], length: number): string {
  if (text.length <= length) return text;
  const plain = plainOf(text);
  const places = words.map((word) => plain.indexOf(word)).filter((at) => at >= 0);
  const at = Math.min(...places, text.length - 1);
  const before = places.length > 0 ? text.slice(Math.max(0, at - length / 2), at) : "";
  const begin = at - (/(?:^|[\n.!?。])\s*([^\n.!?。]*)$/.exec(before)?.[1]?.length ?? 0);
  return cut(text, places.length > 0 ? Math.max(0, begin) : 0, length);
}
const cut = (text: string, from: number, length: number): string =>
  `${from > 0 ? "…" : ""}${text.slice(from, from + length).trim()}${from + length < text.length ? "…" : ""}`;

/** The same for an agent: it finds what the person it works for may read. With more than one in a project, each needs a `name`. */
export function finder({ name = "find", ...given }: FindOptions & { name?: string } = {}) {
  const { any = true, limit = 6, length = 1500, ...options } = given;
  const made: Action = tool({
    name,
    description:
      "Finds what is written here. If nothing fits, try other words for the same. Say in your answer where it stands: the title, with the address as a link if there is one. What isn't found here, say so.",
    effect: "read",
    inputSchema: z.object({ words: z.string().min(1).max(500) }),
    execute: ({ words }) => find(words, { ...options, any, limit, length }),
  });
  // Asked each time: which models are searched is known once the project has begun.
  return Object.defineProperty(made, "untrusted", {
    get: () => insideOf(options.in).some(({ model }) => model.tools.list.untrusted),
  });
}
