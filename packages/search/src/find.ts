import { SawhorseError, sql, tool, z, type Action, type Model } from "sawhorse";
import type { Engine } from "./engine.ts";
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
let engine: Engine | undefined;
export function searchIn(all: ReadonlyMap<string, Searched>, by?: Engine): void {
  searched = all;
  engine = by;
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
  const inside = insideOf(options.in).map(({ model }) => model.name);
  const asked = await understand(text);
  if (asked.words.length === 0 || inside.length === 0) return [];
  const [hits, values] = (await byEngine(text, inside)) ?? byWords(asked, inside, !any);
  const each = inside.map((name) => {
    const table = tableOf(name);
    return `select '${name}' as model, hits.rank, to_jsonb(t) as row from hits join "${table}" t on t.id = hits.record where hits.model = '${table}'`;
  });
  const rows = await sql<Row>(
    `with hits as materialized (${hits})
     select model, row from (${each.join(" union all ")}) one order by rank desc, row->>'created' desc limit ${Math.min(Math.max(1, Math.trunc(limit)), 100)}`,
    values,
  );
  return rows.map(({ model, row }) => foundOf(searched!.get(model)!, row, asked.words, length));
}

type Hits = [query: string, values: unknown[]];
const byWords = ({ exact, loose }: Asked, inside: string[], every: boolean): Hits => [
  "select * from search.hits($1, $2, $3, $4)",
  [exact, loose, inside.map(tableOf), every],
];
async function byEngine(text: string, inside: string[]): Promise<Hits | undefined> {
  try {
    const found = await engine?.find(text, inside, 1000);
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

/** As a part of an address: a path stays a path. */
const inAddress = (value: unknown): string =>
  encodeURI(textOf(value)).replaceAll(/[?#]/g, encodeURIComponent);

export function titleAndText(row: Record<string, unknown>, fields: readonly string[]) {
  const [title = "", ...rest] = fields.map((name) => textOf(row[name]));
  return { title, text: rest.filter(Boolean).join("\n\n") };
}

function foundOf(
  { model, fields, page }: Searched,
  row: Row["row"],
  words: readonly string[],
  length: number,
): Found {
  const { title, text } = titleAndText(row, fields);
  return {
    model: model.name,
    kind: model.title,
    id: row.id,
    title: title.slice(0, 200),
    text: around(text, words, length),
    ...(page && { address: page.replaceAll(/:(\w+)/g, (_, name: string) => inAddress(row[name])) }),
  };
}

/** The part of a long text where the words are: from the beginning of a line or a sentence on. */
function around(text: string, words: readonly string[], length: number): string {
  if (text.length <= length) return text;
  const plain = text.normalize("NFD").replaceAll(/\p{M}/gu, "").toLowerCase();
  const places = words.map((word) => plain.indexOf(word)).filter((at) => at >= 0);
  const at = Math.min(...places, text.length - 1);
  const before = places.length > 0 ? text.slice(Math.max(0, at - length / 2), at) : "";
  const begin = at - (/(?:^|[\n.!?。])\s*([^\n.!?。]*)$/.exec(before)?.[1]?.length ?? 0);
  const start = places.length > 0 ? Math.max(0, begin) : 0;
  return `${start > 0 ? "…" : ""}${text.slice(start, start + length).trim()}…`;
}

/** The same for an agent: it finds what the person it works for may read. With more than one in a project, each needs a `name`. */
export function finder({ name = "find", ...given }: FindOptions & { name?: string } = {}) {
  const { any = true, limit = 6, length = 1500, ...options } = given;
  const made: Action = tool({
    name,
    description:
      "Finds what is written here, by words. If nothing fits, try other words for the same. Say in your answer where it stands: the title, with the address as a link if there is one. What isn't found here, say so.",
    effect: "read",
    inputSchema: z.object({ words: z.string().min(1).max(500) }),
    execute: ({ words }) => find(words, { ...options, any, limit, length }),
  });
  // Asked each time: which models are searched is known once the project has begun.
  return Object.defineProperty(made, "untrusted", {
    get: () => insideOf(options.in).some(({ model }) => model.tools.list.untrusted),
  });
}
