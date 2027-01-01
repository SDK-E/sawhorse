import { Feed } from "feed";
import type { Model } from "sawhorse";
import { addressOf, asStranger, type Host, type Named, type Row } from "./records.ts";

/** One thing in a feed, as its readers see it. */
export interface FeedItem {
  title: string;
  /** In a sentence or two. */
  text?: string | undefined;
  /** All of it, as HTML. */
  html?: string | undefined;
  /** The address of a picture, `/api/files/…` or a whole one. */
  picture?: string | undefined;
  /** When it came out. Left out: when the record was made. */
  date?: string | Date | undefined;
}
/** One feed: whose records are in it, and what it tells of each. */
export interface FeedOptions {
  /** Whose records are in it: a model or its name. */
  of: Named;
  /** What the feed is called. */
  title: string;
  /** What it is about, in a sentence. */
  text?: string;
  /** The page of each record: `"/recipes/:slug"`. */
  page: string;
  /** Only some of them: `{ published: true }`. */
  where?: object;
  /** The newest first when left out. By another field: `"-published"`. */
  order?: string;
  /** Left out: 20. */
  limit?: number;
  /** What is told of a record. Left out: what people call it, and nothing more. */
  // oxlint-disable-next-line typescript/no-explicit-any -- each model has fields of its own
  item?: (record: any) => FeedItem;
}

const KINDS = {
  json: { type: "application/feed+json", write: (it: Feed) => it.json1() },
  atom: { type: "application/atom+xml", write: (it: Feed) => it.atom1() },
  xml: { type: "application/rss+xml", write: (it: Feed) => it.rss2() },
};
/** `/feed.xml` is RSS, `/feed.atom` Atom and `/feed.json` JSON Feed. */
const kindOf = (path: string) => KINDS[path.split(".").at(-1) as keyof typeof KINDS] ?? KINDS.xml;
export const typeOf = (path: string): string => kindOf(path).type;

export async function feed(
  here: Host,
  path: string,
  model: Model,
  { title, text = title, page, where, order, limit = 20, item }: FeedOptions,
): Promise<string> {
  const at = (one: string): string => new URL(one, here.url).href;
  const rows = (await asStranger(here, () =>
    model.list({ names: true, limit, ...(where && { where }), ...(order && { order }) }),
  )) as unknown as (Row & { names: { id?: string } })[];
  const told = rows.flatMap((row) => {
    const address = addressOf(page, row);
    if (address === undefined) return [];
    const { date = row.created, ...said } = item?.(row) ?? { title: row.names.id ?? row.id };
    return [{ said, link: at(address), date: new Date(date) }];
  });
  const made = new Feed({
    title,
    description: text,
    id: at("/"),
    link: at("/"),
    feedLinks: { [path.split(".").at(-1) === "xml" ? "rss" : path.split(".").at(-1)!]: at(path) },
    copyright: "",
    updated: told[0]?.date ?? new Date(0),
  });
  for (const { said, link, date } of told)
    made.addItem({
      title: said.title,
      id: link,
      link,
      date,
      ...(said.text && { description: said.text }),
      ...(said.html && { content: said.html }),
      ...(said.picture && { image: at(said.picture) }),
    });
  return kindOf(path).write(made);
}
