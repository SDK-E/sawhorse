import { SawhorseError, type AddOn, type Model } from "sawhorse";

/** The project, as an add-on meets it. */
export type Host = Parameters<AddOn["begin"]>[0];
/** A model, or its name: in the configuration a name is enough. */
export type Named = string | { name: string };
/** The fields that fill the placeholders of an address, and whatever else is asked of it. */
export type Row = Readonly<Record<string, unknown>> & { id: string; created: string };

const wrong = (words: string): Error =>
  new SawhorseError("not_configured", `seo in sawhorse.config.ts: ${words}`);

export function modelOf({ things }: Pick<Host, "things">, named: Named): Model {
  const name = typeof named === "string" ? named : named.name;
  const found = things().find((one) => one.kind === "model" && one.name === name);
  if (!found) throw wrong(`there is no model "${name}".`);
  return found.made as Model;
}

/** `/recipes/:slug` */
const PLACE = /:(\w+)/g;
/** Throws when this address has a placeholder that no record can fill. */
export function mustFit(path: string, model: Model): void {
  const fields = new Set(["id", ...model.fields.map(({ name }) => name)]);
  for (const [, name] of path.matchAll(PLACE))
    if (!fields.has(name!))
      throw wrong(`${path} needs "${name}", and ${model.name} has no such field.`);
}
/** The address of this record. Undefined when it lacks something that stands in it. */
export function addressOf(path: string, row: Row): string | undefined {
  const names = [...path.matchAll(PLACE)].map(([, name]) => name!);
  if (names.some((name) => row[name] === undefined || row[name] === null || row[name] === ""))
    return undefined;
  return path.replace(PLACE, (_, name: string) => encodeURIComponent(String(row[name])));
}

/** A guest who owns nothing. Nobody at all would be the project itself, which sees everything. */
const STRANGER = { who: "guest:robot" };
/** What anybody may see who isn't signed in: nothing else ever stands in a list for strangers. */
export const asStranger = <T>({ machine }: Pick<Host, "machine">, work: () => Promise<T>) =>
  machine.read(STRANGER, work);
