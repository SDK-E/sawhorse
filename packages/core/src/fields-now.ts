import { SawhorseError } from "./error.ts";
import type { Field } from "./field.ts";
import { quoted, tableOf, text } from "./rule.ts";
import { columnOf, literal, noWall, type Described, type Shape, type Steps } from "./shape.ts";

type Kept = Shape["fields"];
interface Table {
  table: string;
  model: string;
  kept: Kept;
  /** What `changes` says and wasn't done here yet. */
  news: Record<string, string | null>;
  steps: Steps;
  today: ReadonlySet<string>;
}

/** The fields of today over those the table has. What is left out stays there, so nothing is lost by a change of the file. */
export function fieldSteps(model: Described, old: Shape, steps: Steps) {
  const { name, fields, changes = {} } = model;
  const isNew = steps.first.length > 0;
  const done = old.changed ?? {};
  const news = Object.fromEntries(
    Object.entries(changes).filter(([field, how]) => !isNew && done[field] !== how),
  );
  const kept: Kept = structuredClone(old.fields);
  const today = new Set(fields.map((field) => field.name));
  for (const [field, how] of Object.entries(news))
    if (how !== null && !today.has(field))
      throw no(name, `changes says what fills "${field}", and there is no such field.`);
  const at: Table = { table: tableOf(name), model: name, kept, news, steps, today };
  // New names last: what fills the others is said of the record as it was.
  const moves = new Set(fields.filter((field) => nameBefore(field, at)));
  const come = fields.filter((one) => !kept[one.name] && !news[one.name] && !moves.has(one));
  for (const field of fields) if (!moves.has(field)) growBy(field, at);
  for (const field of moves) growBy(rename(field, at), at);
  return { fields: { kept, gone: shrink(at, come) }, changed: { ...done, ...changes } };
}

/** What isn't there any more. */
function shrink(at: Table, come: readonly Field[]): string[] {
  const gone: string[] = [];
  for (const [field, had] of Object.entries(at.kept)) {
    if (at.today.has(field)) continue;
    if (at.news[field] === null) gone.push(...throwAway(field, at));
    else if (!had.gone) leaveOut(field, at, come);
  }
  return gone;
}

function leaveOut(field: string, { table, kept, steps }: Table, come: readonly Field[]): void {
  const had = kept[field]!;
  if (!had.optional)
    steps.first.push(`alter table ${table} alter column ${quoted(field)} drop not null`);
  kept[field] = { ...had, optional: true, gone: true };
  steps.says.push({ words: `  ${field} is left out and stays stored.`, held: field });
  const like = come.find(({ type }) => type === had.type);
  if (like) steps.doubt ??= [field, like.name];
}

/** Also from what is written down about the records. */
function throwAway(field: string, { table, model, kept, steps }: Table): string[] {
  delete kept[field];
  steps.says.push({ words: `- ${field} goes for good.`, held: field, loses: true });
  const [here, key] = [text(tableOf(model).slice(1, -1)), text(field)];
  return [
    `alter table ${table} drop column ${quoted(field)}`,
    ...["change", "change_old"].map(
      (one) =>
        `update sawhorse.${one} set before = before - ${key}, after = after - ${key} where model = ${here} and (before ? ${key} or after ? ${key})`,
    ),
  ];
}

/** One field of today, over what the table has. */
function growBy(field: Field, at: Table): void {
  const { name, type, optional, link } = field;
  const { table, kept, steps, model } = at;
  const how = at.news[name];
  if (how === null) throw no(model, `"${name}" is a field, and changes throws it away.`);
  const had = kept[name];
  if (had) alter(field, at, how);
  else add(field, at, how);
  if (link && !had?.link) steps.later.push(...leadsTo(table, quoted(name), link, optional));
  kept[name] = { type, optional, ...(link && { link }) };
}

function alter(field: Field, at: Table, how: string | undefined): void {
  const { name, type, optional } = field;
  const { table, kept, steps } = at;
  const had = kept[name]!;
  const column = quoted(name);
  if (columnOf(had.type) !== columnOf(type)) convert(field, at, how);
  else if (how && how !== name) {
    steps.first.push(...fill(table, column, how));
    steps.says.push({ words: `~ ${name} is filled again, with ${how}`, held: name, loses: true });
  }
  if (had.optional === optional) return;
  const change = `alter column ${column}`;
  // What had a default and may be empty now has none any more.
  const now = optional ? `drop not null, ${change} drop default` : "set not null";
  steps.first.push(`alter table ${table} ${change} ${now}`);
  steps.says.push({ words: `~ ${name} ${optional ? "may be empty" : "must be there"}` });
}

/** It only has a new name when the other one is gone, and of the same kind. */
function nameBefore({ name, type }: Field, { kept, news, today }: Table): string | undefined {
  const from = news[name] ?? "";
  if (kept[name] || today.has(from) || !kept[from]) return;
  return columnOf(kept[from].type) === columnOf(type) ? from : undefined;
}

function rename(field: Field, at: Table): Field {
  const { table, kept, news, steps } = at;
  const { name } = field;
  const from = nameBefore(field, at)!;
  steps.first.push(`alter table ${table} rename column ${quoted(from)} to ${quoted(name)}`);
  steps.says.push({ words: `~ ${from} is called ${name} now` });
  kept[name] = kept[from]!;
  delete kept[from];
  news[name] = name;
  return field;
}

function add(field: Field, { table, steps }: Table, how: string | undefined): void {
  const { name, type, optional } = field;
  const column = quoted(name);
  const usual = usualOf(field);
  const must = `alter table ${table} alter column ${column} set not null`;
  steps.first.push(
    `alter table ${table} add column ${column} ${columnOf(type)}${optional || how ? "" : " not null"}${usual && ` default ${usual}`}`,
    ...(how ? [...fill(table, column, how), ...(optional ? [] : [must])] : []),
  );
  steps.says.push({ words: `+ ${name} (${type})${how ? `, filled with ${how}` : ""}` });
}

/** The database's own rules may lean on it, so they are put up again after. */
function convert(
  field: Field,
  { table, model, kept, steps }: Table,
  how: string | undefined,
): void {
  const { name, type } = field;
  const had = kept[name]!.type;
  if (!how)
    throw no(
      model,
      `${name} was ${had} and is ${type} now. Say how to turn what is stored into it, in the words of PostgreSQL: changes: { ${name}: "${quoted(name).slice(1, -1)}::${columnOf(type)}" }.`,
    );
  const change = `alter table ${table} alter column ${quoted(name)}`;
  const usual = usualOf(field);
  steps.first.push(
    ...noWall(table),
    `${change} drop default`,
    `${change} type ${columnOf(type)} using (${how})`,
    ...(usual ? [`${change} set default ${usual}`] : []),
  );
  steps.says.push({
    words: `~ ${name}: ${had} becomes ${type}, by ${how}`,
    held: name,
    loses: true,
  });
}

/** Nobody did this, so it isn't written down as somebody's change. */
const fill = (table: string, column: string, how: string): string[] => [
  `alter table ${table} disable trigger record`,
  `update ${table} set ${column} = (${how})`,
  `alter table ${table} enable trigger record`,
];

const leadsTo = (table: string, column: string, link: string, optional: boolean): string[] => [
  `alter table ${table} add foreign key (${column}) references ${tableOf(link)} on delete ${optional ? "set null" : "cascade"} deferrable`,
  `create index on ${table} (${column})`,
];

const usualOf = ({ default: usual, type }: Field): string =>
  usual === undefined ? "" : literal(usual, type);

const no = (model: string, why: string): SawhorseError =>
  new SawhorseError("core.model", `The model "${model}": ${why} Nothing was changed.`, {
    status: 500,
  });
