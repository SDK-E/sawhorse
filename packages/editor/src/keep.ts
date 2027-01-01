import { action, asProject, job, SawhorseError, sql, z } from "sawhorse";
import type { Action, AddOn, Model } from "sawhorse";
import * as tables from "./tables.ts";

export type Here = Parameters<AddOn["begin"]>[0];
/** Which text: a field of a record. */
export interface Place {
  of: string;
  record: string;
  field: string;
}
/** A change somebody made, and its number. */
export interface Step {
  n: number;
  change: string;
}
export interface Text {
  id: string;
  /** All of it as it was when the record said `words`. */
  base: string | null;
  words: string;
  last: number;
  steps: Step[];
}
type Words = Readonly<Record<string, string | null>>;

const isFormatted = ({ fields }: Model, name: string): boolean =>
  fields.some((field) => field.name === name && (field.type as string) === "formatted");
export function modelOf({ things }: Here, { of, field }: Pick<Place, "of" | "field">): Model {
  const made = things().find(({ kind, name }) => kind === "model" && name === of)?.made as Model;
  if (made && isFormatted(made, field)) return made;
  throw new SawhorseError("not_found", `${of} has no formatted field "${field}".`);
}
export const tableOf = (model: string): string => model.replaceAll("-", "_");

/** Brings what several people wrote into the record, in the name of one of them. */
export const keeping = (here: Here): Action =>
  action({
    name: "editor-keep",
    description: "Brings what several people wrote into the record",
    inputSchema: z.object({ text: z.string() }),
    async execute({ text: id }) {
      type Row = Text & { model: string; record: string; field: string };
      const [text] = await asProject(() => sql<Row>(tables.HOLD, [id]));
      const steps = await asProject(() => sql<Step>(tables.STEPS, [id]));
      if (!text || steps.length === 0) return;
      const { model, record, field, base, words } = text;
      const made = modelOf(here, { of: model, field });
      const now = (await made.get(record)) as Words | undefined;
      // Somebody changed it elsewhere. A page that has it open brings that in first, now or when it is opened again.
      if (!now || (now[field] ?? "") !== words) return;
      const { joined, wordsOf } = await import("./merge.ts");
      const whole = joined([...(base ? [base] : []), ...steps.map(({ change }) => change)]);
      const said = wordsOf(whole);
      const then = (said === words ? now : await made.change(record, { [field]: said })) as Words;
      await asProject(() => sql(tables.KEPT, [id, whole, then[field] ?? ""]));
      await asProject(() => sql(tables.SHORTER, [id, steps.at(-1)!.n]));
    },
  });

export const tidying = ({ machine, things }: Here): Action =>
  job({
    name: "editor-tidy",
    schedule: "every day at 4:10",
    async execute() {
      for (const { kind, name } of things())
        if (kind === "model") await machine.rows(tables.TIDY(tableOf(name)), [name]);
    },
  });
