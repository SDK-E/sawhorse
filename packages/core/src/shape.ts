import type { Pool, PoolClient } from "pg";
import type { Action } from "./action.ts";
import { openDatabase, together } from "./database.ts";
import { fieldSteps } from "./fields-now.ts";
import { keepApart, type Apart } from "./apart.ts";
import { SawhorseError } from "./error.ts";
import type { Field, FieldType } from "./field.ts";
import { applyHappenings } from "./happens.ts";
import type { Index } from "./indexes.ts";
import { conditionOf, quoted, tableOf, text, type Rules } from "./rule.ts";

/** What the database has to know of a model. */
export interface Described {
  readonly name: string;
  readonly fields: readonly Field[];
  readonly read: Rules;
  readonly write: Rules;
  readonly unique: readonly (readonly string[])[];
  readonly index?: readonly Index[] | undefined;
  readonly noOverlap?: Apart | undefined;
  readonly forGood?: boolean | undefined;
  readonly noHistory?: boolean | undefined;
  readonly changes?: Readonly<Record<string, string | null>>;
}

/** What is kept of a model, to see later what is new. A field that is gone stays, so nothing stored is ever lost here. */
export interface Shape {
  fields: Record<string, { type: FieldType; optional: boolean; link?: string; gone?: true }>;
  rules: string[];
  unique: string[];
  index?: string[];
  apart?: string;
  forGood?: boolean;
  noHistory?: boolean;
  /** What `changes` said and was done. */
  changed?: Record<string, string | null>;
}

const COLUMN: Partial<Record<FieldType, string>> = {
  number: "double precision",
  money: "numeric",
  boolean: "boolean",
  date: "date",
  time: "timestamptz",
  position: "jsonb",
  list: "jsonb",
  other: "jsonb",
};
export const columnOf = (type: FieldType): string => COLUMN[type] ?? "text";

/** Brings the tables of the models up to date, and what happens by itself: all of it, or nothing. What could lose something is refused, with the reason. */
export async function applyAll(
  pool: Pool,
  made: readonly (Action | Described)[],
  careful = false,
): Promise<void> {
  const models = made.filter((one): one is Described => "fields" in one);
  const actions = made.filter((one): one is Action => "execute" in one);
  await together(pool, async (client) => {
    const steps = await stepsOf(client, models);
    if (careful) mustLoseNothing(steps);
    await bring(client, steps);
    await applyHappenings(client, actions);
  });
}

/** Live, what can't be taken back waits for somebody who saw it. */
function mustLoseNothing(steps: All): void {
  const all = steps.flatMap(({ model, says }) =>
    says.filter(({ loses }) => loses).map(({ words }) => `\n  ${model.name}: ${words}`),
  );
  if (all.length > 0)
    throw new SawhorseError(
      "core.model",
      `What is stored changes for good:${all.join("")}\nSee it with \`sawhorse migrate\`, do it with \`sawhorse migrate --yes\`, then start again. Nothing was changed.`,
      { status: 500 },
    );
}

/** What a model needs, in words and in SQL. */
export interface Planned {
  model: string;
  says: string[];
  sql: string[];
}
/** What a start would do to these tables, and with `now` it is done: all of it, or nothing. Undefined: nothing was ever started there. */
export async function planFor(
  address: string,
  models: readonly Described[],
  now = false,
): Promise<Planned[] | undefined> {
  const { pool } = openDatabase(address);
  let planned: Planned[] | undefined;
  try {
    await together(pool, async (client) => {
      const { rows } = await client.query("select to_regclass('sawhorse.model') as it");
      if (!rows[0].it) return;
      const steps = await stepsOf(client, models);
      planned = [];
      for (const { model, first, later, says } of steps) {
        const told: string[] = [];
        for (const { words, held } of says)
          told.push(words + (held ? await holding(client, model.name, held) : ""));
        if (told.length > 0)
          planned.push({ model: model.name, says: told, sql: [...first, ...later] });
      }
      if (now) await bring(client, steps);
    });
  } finally {
    await pool.end();
  }
  return planned;
}
async function holding(client: PoolClient, model: string, field: string): Promise<string> {
  const asks = `select count(${quoted(field)})::int as n from ${tableOf(model)}`;
  const { n } = (await client.query<{ n: number }>(asks)).rows[0]!;
  return ` Records that hold something there: ${n}.`;
}

type All = ({ model: Described } & Steps)[];
async function stepsOf(client: PoolClient, models: readonly Described[]): Promise<All> {
  const { rows } = await client.query<{ name: string; shape: Shape }>(
    "select name, shape from sawhorse.model",
  );
  const before = new Map(rows.map(({ name, shape }) => [name, shape]));
  const all = models.map((model) => ({ model, ...stepsFor(model, before.get(model.name)) }));
  for (const { model, doubt } of all) if (doubt) await mustBeClear(client, model.name, doubt);
  return all;
}

/** One left and one like it came: the same under another name, or not? Only who wrote it knows. */
async function mustBeClear(client: PoolClient, model: string, [gone, come]: Doubt): Promise<void> {
  const asks = `select from ${tableOf(model)} where ${quoted(gone)} is not null limit 1`;
  if ((await client.query(asks)).rows.length === 0) return;
  throw new SawhorseError(
    "core.model",
    `${model}.${gone} is gone and ${model}.${come} is new, and records hold a ${gone}. Say in the model what it is: changes: { ${come}: "${gone}" } for a new name, { ${gone}: null } to throw the old one away, { ${come}: "null" } to begin empty and keep it. Nothing was changed.`,
    { status: 500 },
  );
}

/** Tables first, then what leads from one to another. */
async function bring(client: PoolClient, all: All): Promise<void> {
  for (const { model, first } of all) await run(client, model, first);
  for (const { model, later } of all) await run(client, model, later);
}

async function run(client: PoolClient, { name }: Described, steps: string[]): Promise<void> {
  for (const step of steps)
    await client.query(step).catch((error: Error & { code?: string }) => {
      const hint =
        error.code === "23502"
          ? " Records are there already. Give the field .default(…) or .optional(), or say in changes what fills it."
          : "";
      throw new SawhorseError(
        "core.model",
        `The model "${name}" can't be brought up to date: ${error.message}.${hint} Nothing was changed.`,
        { status: 500, cause: error },
      );
    });
}

type Doubt = readonly [gone: string, come: string];
/** What is to be done: `first` in every table by itself, `later` what leads to others. */
export interface Steps {
  first: string[];
  later: string[];
  /** The same for people. `held`: the field whose values are to be counted. `loses`: it can't be taken back. */
  says: { words: string; held?: string; loses?: true }[];
  doubt?: Doubt;
}

function stepsFor(model: Described, before: Shape | undefined): Steps {
  const table = tableOf(model.name);
  const old: Shape = before ?? { fields: {}, rules: [], unique: [] };
  const steps: Steps = { first: [], later: [], says: [] };
  if (!before) {
    steps.first.push(create(table));
    steps.says.push({ words: "+ a new table" });
  }
  const { fields, changed } = fieldSteps(model, old, steps);
  const { says } = steps;

  const rules = [model.read, model.write].map((rule) => conditionOf(rule, model.fields, table));
  const isOther = rules.join() !== old.rules.join();
  if (isOther && before) says.push({ words: "~ who may read and write" });
  if (isOther || steps.first.some((step) => step.includes("drop policy")))
    steps.later.push(...wall(table, rules));

  const unique = keepUnique(model, old.unique, steps);
  const index = keepIndex(model, old.index, steps);
  const forGood = keepForGood(model, old.forGood, steps);
  const noHistory = keepHistory(model, old.noHistory, steps);
  const apart = keepApart(model, old.apart, steps);
  // Last: rules and indexes lean on it no more.
  steps.later.push(...fields.gone);

  const shape = JSON.stringify({
    fields: fields.kept,
    rules,
    unique,
    ...index,
    apart,
    ...forGood,
    ...noHistory,
    changed,
  } satisfies Shape);
  if (shape !== JSON.stringify(before))
    steps.later.push(
      `insert into sawhorse.model values (${text(model.name)}, ${text(shape)}) on conflict (name) do update set shape = excluded.shape`,
    );
  return steps;
}

function keepUnique(model: Described, before: string[], { first, later, says }: Steps) {
  const table = tableOf(model.name);
  const unique = model.unique.map((names) => names.map(quoted).join(", "));
  for (const one of before.filter((it) => !unique.includes(it))) {
    first.push(`drop index if exists ${indexOf(table, one)}`);
    says.push({ words: `~ ${one} may be there several times` });
  }
  for (const one of unique.filter((it) => !before.includes(it))) {
    later.push(`create unique index ${indexOf(table, one)} on ${table} (${one})`);
    says.push({ words: `~ ${one} only once` });
  }
  return unique;
}

/** Only what is said of them: they are made beside the work, in `indexes.ts`. */
function keepIndex(model: Described, before: string[] = [], { says }: Steps) {
  const index = (model.index ?? []).map((one) => one.join(", "));
  for (const one of index.filter((it) => !before.includes(it)))
    says.push({ words: `+ an index by ${one}, made once it runs` });
  return index.length > 0 ? { index } : {};
}

/** The wall in front of records that are written once. */
function keepForGood({ name, forGood }: Described, before: boolean | undefined, { later }: Steps) {
  if (forGood && !before)
    later.push(
      `create trigger for_good before update or delete on ${tableOf(name)} for each row execute function sawhorse.for_good()`,
    );
  if (!forGood && before) later.push(`drop trigger for_good on ${tableOf(name)}`);
  return forGood ? ({ forGood } as const) : {};
}

/** What was written down before stays, whichever way it changes. */
function keepHistory({ name, noHistory = false }: Described, before = false, steps: Steps) {
  const kept = noHistory ? { noHistory } : {};
  if (noHistory === before) return kept;
  const table = tableOf(name);
  steps.later.push(`drop trigger record on ${table}`, recordOn(table, noHistory ? "'no'" : ""));
  const words = noHistory ? "no history from now on, and nobody can undo" : "its history again";
  steps.says.push({ words: `~ ${words}` });
  return kept;
}
const recordOn = (table: string, how = ""): string =>
  `create trigger record after insert or update or delete on ${table} for each row execute function sawhorse.record(${how})`;

const create = (table: string): string => `
  create table ${table} (id text primary key default sawhorse.new_id(),
    owner text not null default current_setting('app.who'), created timestamptz not null default now());
  create index on ${table} (owner);
  alter table ${table} enable row level security;
  select sawhorse.let(${text(`select, insert, update, delete on ${table}`)});
  ${recordOn(table)};
  create trigger changed after insert or update or delete on ${table} for each statement execute function sawhorse.changed()`;

export const noWall = (table: string): string[] => [
  `drop policy if exists see on ${table}`,
  `drop policy if exists own on ${table}`,
];
const wall = (table: string, [read, write]: string[]): string[] => [
  ...noWall(table),
  `create policy see on ${table} for select using (${read})`,
  `create policy own on ${table} using (${write}) with check (${write})`,
];

const indexOf = (table: string, columns: string): string =>
  quoted(`${table} ${columns}`.replaceAll('"', ""));

export const literal = (value: unknown, type: FieldType): string =>
  `${text(columnOf(type) === "jsonb" || typeof value !== "string" ? JSON.stringify(value) : value)}::${columnOf(type)}`;
