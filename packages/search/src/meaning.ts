import { sql, type AddOn } from "sawhorse";
import { tableOf, titleAndText, type Searched } from "./find.ts";

/** A model that says what texts mean. Any embedding model of the AI SDK is one. */
export interface MeaningModel {
  readonly modelId: string;
  /** How many texts it takes at once. */
  readonly maxEmbeddingsPerCall?: number | undefined | PromiseLike<number | undefined>;
  doEmbed(given: { values: string[] }): PromiseLike<{ embeddings: number[][] }>;
  /** From which closeness on two texts belong together, from 0 to 1. Each model has its own. */
  readonly enough?: number;
}
/** A piece of a record that is close to what somebody asked. */
export interface Close {
  model: string;
  row: Row & { id: string };
  /** Where in its text that piece begins. */
  from: number;
}
type Machine = Parameters<AddOn["begin"]>[0]["machine"];

const LONGEST = 600;
const MOST_PIECES = 200;
/** A long text in pieces, one after the other, each from the beginning of a paragraph or a sentence on. One meaning for all of it would say little. */
export function piecesOf(text: string): string[] {
  const pieces = [""];
  for (const part of text.match(PARTS) ?? []) {
    const last = pieces.at(-1)!;
    const full = last.length + part.length > LONGEST;
    if (last && (full || (/\n\s*\n$/.test(last) && last.length > LONGEST / 3))) pieces.push(part);
    else pieces.push(pieces.pop()! + part);
  }
  return pieces.slice(0, MOST_PIECES);
}
/** Sentences, with the space behind them. */
const PARTS = new RegExp(
  `[^]{1,${LONGEST - 1}}?(?:\\n\\s*\\n|[.!?。]\\s+|$)|[^]{1,${LONGEST}}`,
  "g",
);

/** With a length of one, so that how close two are is one sum. */
function even(numbers: readonly number[]): number[] {
  const length = Math.hypot(...numbers) || 1;
  return numbers.map((one) => one / length);
}
/** Only the signs: a hundred thousand of them are looked through in some milliseconds, by PostgreSQL as it is. */
const signsOf = (numbers: readonly number[]): string =>
  numbers.map((one) => (one > 0 ? 1 : 0)).join("");

/** At most as many as it takes at once. */
async function meanings(model: MeaningModel, texts: string[]): Promise<number[][]> {
  const most = Math.min((await model.maxEmbeddingsPerCall) ?? 32, 96);
  const all: number[][] = [];
  for (let at = 0; at < texts.length; at += most) {
    const { embeddings } = await model.doEmbed({ values: texts.slice(at, at + most) });
    all.push(...embeddings.map(even));
  }
  return all;
}

const AT_ONCE = 32;
/** Reads what is new or was changed. Whoever searches finds it by its words until then. */
export async function learn(
  machine: Machine,
  model: MeaningModel,
  all: Iterable<Searched>,
): Promise<void> {
  for (const one of all) while (await learnSome(machine, model, one));
}

type Row = Record<string, unknown>;
/** Says whether there may be more. */
async function learnSome(
  machine: Machine,
  model: MeaningModel,
  { model: { name }, fields }: Searched,
): Promise<boolean> {
  const table = tableOf(name);
  const some = await machine.rows<{ id: string; seen: string; row: Row | null }>(
    `select e.record as id, e.xmin::text as seen, to_jsonb(t) as row from search.entry e
       left join "${table}" t on t.id = e.record where e.model = '${table}' and not e.meant limit ${AT_ONCE}`,
  );
  const pieces = some.flatMap(({ id, row }) => {
    if (!row) return [];
    const { title, text } = titleAndText(row, fields);
    return piecesOf(text).map((piece, part) => ({ id, part, text: `${title}\n${piece}` }));
  });
  const exact = await meanings(
    model,
    pieces.map(({ text }) => text),
  );
  await machine.rows("delete from search.meaning where model = $1 and record = any ($2)", [
    table,
    some.map(({ id }) => id),
  ]);
  await machine.rows(
    `insert into search.meaning select $1, id, part, signs::bit varying, exact::real[]
       from unnest($2::text[], $3::int[], $4::text[], $5::text[]) n (id, part, signs, exact) on conflict do nothing`,
    [
      table,
      pieces.map(({ id }) => id),
      pieces.map(({ part }) => part),
      exact.map(signsOf),
      exact.map((numbers) => `{${numbers.join()}}`),
    ],
  );
  // One that was saved again meanwhile isn't read yet.
  await machine.rows(
    `update search.entry e set meant = true from unnest($1::text[], $2::text[]) s (id, seen)
       where model = '${table}' and record = s.id and e.xmin::text = s.seen`,
    [some.map(({ id }) => id), some.map(({ seen }) => seen)],
  );
  return some.length === AT_ONCE;
}

const KEPT = 1000;
/** What was asked is asked again, letter by letter and by others. */
const asked = new Map<string, number[]>();
async function meaningOf(model: MeaningModel, text: string): Promise<number[]> {
  const key = `${model.modelId} ${text}`;
  const numbers = asked.get(key) ?? (await meanings(model, [text]))[0]!;
  asked.delete(key);
  asked.set(key, numbers);
  if (asked.size > KEPT) asked.delete(asked.keys().next().value!);
  return numbers;
}

/** The signs choose this many pieces, and the numbers put them in order. */
const CHOSEN = 100;
type Found = {
  seen: number;
  kept: number;
  rows: { model: string; part: number; row: Close["row"] }[];
};
/**
 * What means something like it and whoever asks may read, the closest first. What others keep to themselves is left out
 * before the best are chosen: when too few stay, it looks further.
 */
export async function close(
  model: MeaningModel,
  text: string,
  inside: readonly Searched[],
  limit: number,
): Promise<Close[]> {
  const meaning = await meaningOf(model, text);
  const byTable = new Map(inside.map((one) => [tableOf(one.model.name), one]));
  const each = [...byTable.keys()].map(
    (table) =>
      `select n.*, to_jsonb(t) as row from near n join "${table}" t on t.id = n.record where n.model = '${table}'`,
  );
  const look = async (far: number): Promise<Found> => {
    const [found] = await sql<Found>(
      `with near as materialized (select * from search.close($1::text::bit varying, $2, $3)),
         mine as materialized (select * from (${each.join(" union all ")}) one order by place limit ${CHOSEN}),
         best as (select m.*, near from mine m join search.closest((select array_agg(model) from mine),
           (select array_agg(record) from mine), (select array_agg(part) from mine), $4::text::real[])
           using (model, record, part) where near >= $5 order by near desc limit ${limit})
       select (select count(*)::int from near) as seen, (select count(*)::int from mine) as kept,
         (select coalesce(jsonb_agg(best order by near desc), '[]') from best) as rows`,
      [signsOf(meaning), [...byTable.keys()], far, `{${meaning.join()}}`, model.enough ?? 0.3],
    );
    return found!.kept < CHOSEN && found!.seen === far ? look(far * 50) : found!;
  };
  return (await look(CHOSEN * 4)).rows.map(({ model: table, part, row }) => {
    const { model: one, fields } = byTable.get(table)!;
    const before = piecesOf(titleAndText(row, fields).text).slice(0, part);
    return { model: one.name, row, from: before.join("").length };
  });
}
