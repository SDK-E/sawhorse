import { action, SawhorseError, z } from "sawhorse";
import type { FieldProps } from "sawhorse/react";
import { standing } from "./counts.ts";
import type { Setting } from "./setting.ts";
import type { Here } from "./settings.ts";

type Asked = FieldProps["field"];
/** What a page has to know of a value to ask for it. */
export interface Field extends Asked {
  optional: boolean;
}
/** These lead to records with rights of their own, which a setting doesn't have. */
const RECORDS = ["file", "image", "link", "person", "other"];
const mustHold = ({ type, fields }: Asked): void => {
  fields?.forEach(mustHold);
  if (fields || !RECORDS.includes(type)) return;
  const why = `A setting can't hold "${type}": what belongs to a record goes in a model.`;
  throw new SawhorseError("not_configured", why);
};

/** A value as fields of a form: one, a group of them, or a list with lines. */
function fieldOf(here: Here, value: z.ZodType): Field {
  const made = action({ name: "value", inputSchema: z.object({ value }), execute: () => {} });
  const field = here.shown({ kind: "action", name: "value", made } as never).fields![0]!;
  mustHold(field);
  return { ...field, optional: field.optional || value.safeParse("").success };
}

/** A setting as a line in the list of all: what everybody has, and whether there is more to it. */
export function describe(here: Here, one: Setting) {
  const { name, options, schema, usual, lines = [] } = one;
  const at = Date.now();
  const [now] = one.counting({});
  const some = standing(lines, at).filter((line) => line !== now && !line.usual);
  return {
    ...options,
    name,
    title: options.title ?? here.shown({ kind: "action", name, made: {} } as never).title,
    field: fieldOf(here, schema),
    value: now ? now.value : usual,
    changed: !!now,
    exceptions: some.length,
    planned: lines.filter(({ back, from }) => !back && from > at).length,
  };
}
export type Described = ReturnType<typeof describe>;
