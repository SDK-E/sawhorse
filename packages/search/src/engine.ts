import type { AddOn } from "sawhorse";
import { tableOf, titleAndText, type Searched } from "./find.ts";

/** Which record it is. */
export interface EngineRecord {
  model: string;
  id: string;
}
/**
 * A search engine of its own, such as Meilisearch, for very many records. It gets every text of the models that are
 * searched, whoever may read them. What it finds is read again as whoever asks, so nobody sees more through it.
 */
export interface Engine {
  /** Takes these in, or their new texts. The same may come twice. */
  put(records: readonly (EngineRecord & { title: string; text: string })[]): Promise<unknown>;
  /** These are gone. */
  drop(records: readonly EngineRecord[]): Promise<unknown>;
  /** What fits, the best first. When it fails, PostgreSQL answers. */
  find(text: string, models: readonly string[], limit: number): Promise<readonly EngineRecord[]>;
}
type Machine = Parameters<AddOn["begin"]>[0]["machine"];
const MANY = 500;

/** Hands the engine what changed since the last time. What it didn't take comes again. */
export async function send(
  machine: Machine,
  engine: Engine,
  all: Iterable<Searched>,
): Promise<void> {
  for (const { model, fields } of all) {
    const table = tableOf(model.name);
    let some: { id: string; seen: string; row: Record<string, unknown> | null }[];
    do {
      some = await machine.rows(
        `select e.record as id, e.xmin::text as seen, to_jsonb(t) as row from search.entry e
           left join "${table}" t on t.id = e.record where e.model = '${table}' and not e.sent limit ${MANY}`,
      );
      const there = some.flatMap(({ id, row }) =>
        row ? [{ model: model.name, id, ...titleAndText(row, { model, fields }) }] : [],
      );
      const gone = some.flatMap(({ id, row }) => (row ? [] : [{ model: model.name, id }]));
      if (there.length > 0) await engine.put(there);
      if (gone.length > 0) await engine.drop(gone);
      // One that was saved again meanwhile isn't sent yet.
      await machine.rows(
        `update search.entry e set sent = true from unnest($1::text[], $2::text[]) s (id, seen)
           where model = '${table}' and record = s.id and e.xmin::text = s.seen`,
        [some.map(({ id }) => id), some.map(({ seen }) => seen)],
      );
    } while (some.length === MANY);
  }
}
