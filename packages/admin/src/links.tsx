import { createContext, useContext, useEffect, useState } from "react";
import { ask, Select, TextField, type FieldProps } from "sawhorse/react";
import type { Field, Known, Row } from "./know.tsx";

const shortOf = (id: string): string => id.slice(0, 8);
/** What a record is called: its first short text. */
export const titleOf = (fields: readonly Field[] = [], row: Row): string => {
  const first = fields.find(({ name, type }) => type === "text" && row[name]);
  return first ? String(row[first.name]) : shortOf(row.id);
};

/** All models here, so that a link knows how what it leads to is called. */
export const Models = createContext<readonly Known[]>([]);

const seen = new Map<string, Promise<Row[]>>();
/** The newest of a model, asked for once a page. */
const newest = (name: string): Promise<Row[]> => {
  const load = () => ask<Row[]>(`/api/models/${name}?options={"limit":500}`).catch(() => []);
  const rows = seen.get(name) ?? load();
  seen.set(name, rows);
  return rows;
};

function useLinked(field: Field) {
  const [rows, setRows] = useState<Row[]>([]);
  const model = useContext(Models).find(({ name }) => name === field.link);
  const name = model?.name;
  useEffect(() => void (name && newest(name).then(setRows)), [name]);
  const options = rows.map((row) => ({ value: row.id, label: titleOf(model?.fields, row) }));
  return { name, options };
}

/** A link in a list: what it leads to, by its name. */
function Shown({ field, value }: { field: Field; value: unknown }) {
  const { name, options } = useLinked(field);
  if (!value) return null;
  const label = options.find((one) => one.value === value)?.label ?? shortOf(String(value));
  return name ? <a href={`/admin/data/${name}/${String(value)}`}>{label}</a> : label;
}

/** A link in a form: one of the records there are. */
function Chosen({ field, value, error, onChange }: FieldProps) {
  const { options } = useLinked(field);
  const given = { label: field.label, value: String(value ?? ""), error, onChange };
  return options.length > 0 ? <Select {...given} options={options} /> : <TextField {...given} />;
}
export const link = { show: Shown, form: Chosen };
