import type { Hono } from "hono";
import { action, sql, SawhorseError, z, type Action, type Model } from "sawhorse";
import type { Asks } from "./admin.ts";
import { covers, told, type Here } from "./looker.ts";

/** The newest that hold this text in any field. PostgreSQL leaves out what this person may not see. */
const FIND = (table: string) => `select id from "${table}" t where exists (
    select from jsonb_each_text(to_jsonb(t)) one where position(lower($1) in lower(one.value)) > 0)
  order by created desc limit 200`;

/** Every change of one record. What stood there before is only for those who may read all of them: once it may have been private. */
const HISTORY = `select c.id::text as id, c.call::text as call, k.name, k.who, k.agent, k.at,
    c.before is null as made, case when $3 then c.before end as before, case when $3 then c.after end as after
  from sawhorse.every_change c join sawhorse.every_call k on k.id = c.call
  where c.model = $1 and c.record = $2 order by c.id desc limit 100`;

const tableOf = ({ name }: Model): string => name.replaceAll("-", "_");

const modelIn = ({ things }: Here, name: string): Model => {
  const found = things().find((thing) => thing.kind === "model" && thing.name === name);
  if (!found) throw new SawhorseError("not_found", `There is no model ${name}.`);
  return found.made as Model;
};

/** Writing, with the rights of whoever writes. No field can be called "-model" or "-id", so these never meet one. */
export const writing = (here: Here, roles: readonly string[]): Action[] => [
  action({
    name: "admin-write",
    description: "Makes a record of a model, or changes one",
    roles,
    inputSchema: z.looseObject({ "-model": z.string(), "-id": z.string().optional() }),
    execute: ({ "-model": name, "-id": id, ...values }) => {
      // Whose a record is stays as it is: a project's own actions may say so, these pages don't.
      if ("owner" in values)
        throw new SawhorseError("invalid_input", "The owner can't be written.");
      const { change, create } = modelIn(here, name);
      return id ? change(id, values) : create(values);
    },
  }),
  action({
    name: "admin-remove",
    description: "Removes a record of a model",
    roles,
    inputSchema: z.object({ model: z.string(), id: z.string() }),
    execute: ({ model, id }) =>
      modelIn(here, model)
        .remove(id)
        .then(() => id),
  }),
];

/** A search in a model, and the history of a record. */
export function addRecords(app: Hono<Asks>, here: Here): void {
  const { machine } = here;
  app.get("/api/admin/find/:model", async ({ json, req, var: { looker } }) => {
    const text = FIND(tableOf(modelIn(here, req.param("model"))));
    const found = await machine.read(looker, () =>
      sql<{ id: string }>(text, [req.query("text") ?? ""]),
    );
    return json(found.map(({ id }) => id));
  });
  app.get("/api/admin/history/:model/:id", async ({ json, req, var: { looker } }) => {
    const [model, id] = [modelIn(here, req.param("model")), req.param("id")];
    await machine.read(looker, () => model.get(id));
    const all = covers(model.read, looker);
    return json(await told(here, looker, HISTORY, [tableOf(model), id, all]));
  });
}
