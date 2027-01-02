import { action, asProject, job, SawhorseError, sql, z } from "sawhorse";
import type { Action, AddOn, Model } from "sawhorse";
import { filesIn } from "./read.ts";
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
/**
 * Who saves is not always who put a picture there: one of them does it for all. So a new one counts only when somebody
 * showed that they may open it, and the project saves it. Any other address leads nowhere, or one could write
 * somebody's file into the text and wait until they save it.
 */
async function kept(made: Model, { record, field, files, words }: Row, said: string) {
  const old = filesIn(words);
  const added = filesIn(said).filter((id) => !old.includes(id));
  const strange = added.filter((id) => !files.includes(id));
  const clean = strange.reduce((text, id) => text.replaceAll(`/api/files/${id}`, "#"), said);
  const change = () => made.change(record, { [field]: clean });
  if (added.length === strange.length) return change();
  const may = "select sawhorse.may_change($1, $2) as yes";
  const [can] = await sql<{ yes: boolean }>(may, [tableOf(made.name), record]);
  return can?.yes ? asProject(change) : change();
}

type Row = Text & { model: string; record: string; field: string; files: string[] };
type Words = Readonly<Record<string, string | null>>;

const isFormatted = ({ fields }: Model, name: string): boolean =>
  fields.some((field) => field.name === name && /^(formatted|illustrated)$/.test(field.type));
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
      const then = (said === words ? now : await kept(made, text, said)) as Words;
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
