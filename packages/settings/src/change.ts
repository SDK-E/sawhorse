import { action, asProject, field, model, SawhorseError, z } from "sawhorse";
import type { Action, Model } from "sawhorse";
import type { Setting } from "./setting.ts";
import type { Here } from "./settings.ts";

export type Made = ReadonlyMap<string, Setting>;
const wrong = (path: string, message: string): Error =>
  new SawhorseError("invalid_input", message, { details: [{ path: [path], message }] });

const PERSON = `select id from people."user" where id = $1 or email = lower($1)`;
/** For whom, as it is kept: without what was left empty, and a person by their id. */
export async function whomIn({ machine }: Here, { options: { by } }: Setting, asked: object) {
  const strange = Object.keys(asked).find((name) => !by.includes(name));
  if (strange) throw wrong("whom", `This setting is the same for each ${strange}.`);
  const whom: Record<string, string> = Object.fromEntries(
    Object.entries(asked).filter(([, value]) => value),
  );
  if (!whom["person"]) return whom;
  const [found] = await machine.rows<{ id: string }>(PERSON, [whom["person"]]);
  if (!found)
    throw wrong("whom", `Nobody with the mail address ${whom["person"]} signed in here yet.`);
  return { ...whom, person: found.id };
}

const WHOM = z.record(z.string(), z.string());
const FIELDS = {
  setting: field.text(),
  value: z.unknown().optional(),
  usual: field.boolean(),
  whom: WHOM,
  share: field.number().optional(),
  from: field.time(),
  until: field.time().optional(),
  reason: field.longText(),
  by: field.person().optional(),
  back: field.boolean().meta({ title: "Taken back" }),
};
const timeOf = (moment?: string | null): number => (moment ? Date.parse(moment) : 0);
const inputSchema = z
  .object({
    setting: z.string(),
    value: z.unknown(),
    usual: z.boolean().default(false).describe("Back to how it came, in place of a value"),
    whom: WHOM.default({}),
    share: z.int().min(1).max(99).nullish(),
    from: field.time().nullish(),
    until: field.time().nullish(),
    reason: z.string().trim().min(1).max(500),
  })
  .refine(({ from, until }) => !until || timeOf(until) > Math.max(Date.now(), timeOf(from)), {
    path: ["until"],
    message: "That is over before it begins.",
  });

/** All changes, and the two ways to make one. Both stand in the history of the project as anything else. */
export function changing(here: Here, made: Made, roles: readonly string[]): (Action | Model)[] {
  // Nobody owns a line: when whoever made it is forgotten, the project must not fall back to what was before.
  const change = model({
    name: "setting-change",
    description: "A setting somebody changed",
    fields: FIELDS,
    read: roles.map((role) => `role:${role}` as const),
    write: "sql:false",
  });
  const asks = (name = "") => made.get(name)?.options.needsApproval ?? false;
  const set = action({
    name: "setting-set",
    description: "Changes a setting of the project, for everybody or for some, now or later",
    roles,
    inputSchema,
    needsApproval: ({ setting }) => asks(setting),
    async execute({ value = null, share, until, ...rest }, { who }) {
      const one = made.get(rest.setting);
      if (!one) throw wrong("setting", `There is no setting ${rest.setting}.`);
      const people = share ? { person: "", ...rest.whom } : rest.whom;
      const whom = await whomIn(here, one, people);
      const message = rest.usual ? undefined : one.wrongOf(value);
      if (message) throw wrong("value", message);
      const from = new Date(Math.max(Date.now(), timeOf(rest.from))).toISOString();
      const line = { ...rest, value: rest.usual ? null : one.schema.parse(value), whom, from };
      const more = { ...(share && { share }), ...(until && { until }), ...(who && { by: who }) };
      return (await asProject(() => change.create({ ...line, ...more }))).id;
    },
  });
  const settingOf = (id: string) =>
    [...made.values()].find(({ lines }) => lines?.some((line) => line.id === id))?.name;
  const takeBack = action({
    name: "setting-take-back",
    description: "Takes back a change of a setting, or lets it count again",
    roles,
    inputSchema: z.object({ id: z.string(), back: z.boolean().default(true) }),
    needsApproval: ({ id }) => asks(settingOf(id)),
    execute: ({ id, back }) => asProject(() => change.change(id, { back })).then(() => id),
  });
  const page = { label: "Settings", href: "/admin/settings" };
  return [change as unknown as Model, Object.assign(set, { page }), takeBack];
}
