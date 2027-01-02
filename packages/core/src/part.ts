import type { Pool } from "pg";
import type { Context } from "./context.ts";
import type { Machine } from "./machine.ts";

type Has = Machine | Context;
const pools = new WeakMap<Has, Pool>();
export const keepPool = <T extends Has>(one: T, pool: Pool): T => {
  pools.set(one, pool);
  return one;
};

/** The machine's own database, for the other packages of the framework. Never for a project: it is behind the walls. */
export const poolOf = (one: Has): Pool => pools.get(one)!;

export { Pause } from "./context.ts";
export { make, type Now } from "./action.ts";
export { fieldsOf, wordsOf, type Field, type FieldType, type Link } from "./field.ts";
export { planFor, type Described, type Planned } from "./shape.ts";
export { languageNow, speaking } from "./save.ts";
export { usualZone } from "./zone.ts";
export { modelNamed } from "./model.ts";
