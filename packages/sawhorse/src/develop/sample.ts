import { SawhorseError, type Model } from "@sdk-e/sawhorse-core";
import { modelNamed, wordsOf, type Field } from "@sdk-e/sawhorse-core/part";
import type { z } from "zod";

type Given<F extends z.ZodRawShape> = z.input<z.ZodObject<F>> & { owner?: string };
/** Values that are the same for all, or say what each is: `{ ripe: true, name: (n) => `Plant ${n}` }`. */
type Said<F extends z.ZodRawShape> = {
  [K in keyof Given<F>]?: Given<F>[K] | ((n: number) => Given<F>[K]);
};
type Rows<F extends z.ZodRawShape> = Awaited<ReturnType<Model<F>["create"]>>[];
type Json = Record<string, any>;

const NAMES =
  "Ana Ben Chloé Dai Elif Farid Greta Hugo Ines Jonas Kofi Lucía Mei Noor Omar Priya".split(" ");
const CITIES = "Lisbon Oslo Nairobi Lyon Osaka Quito Ghent Tunis".split(" ");
const THINGS =
  "Blue Harbour,Old Mill,North Star,Green Lane,Paper Moon,Little Fox,Silver Birch,Long Table".split(
    ",",
  );
const at = <T>(all: readonly T[], n: number): T => all[n % all.length]!;
/** Adds a number when the list of examples begins again, so that each value stays different. */
const once = (all: readonly string[], n: number): string =>
  n < all.length ? at(all, n) : `${at(all, n)} ${Math.floor(n / all.length) + 1}`;
const LINE = "Written by nobody, so that there is something to look at.";

/** What people would write there, by the name of the field. */
const TEXTS: readonly [RegExp, (n: number, about: string) => string][] = [
  [
    /mail/i,
    (n) => `${at(NAMES, n).normalize("NFD").replace(/\W/g, "").toLowerCase()}${n + 1}@example.com`,
  ],
  [/phone|mobile/i, (n) => `+44 20 7946 ${String(n % 10_000).padStart(4, "0")}`],
  [/city|town|place/i, (n) => at(CITIES, n)],
  [/street|address/i, (n) => `${n + 1} Mill Lane`],
  [/url|link|website/i, (n) => `https://example.com/${n + 1}`],
  [/first|last|person|customer|guest/i, (n) => once(NAMES, n)],
  [
    /name|title/i,
    (n, about) =>
      /guest|person|customer|member|player|staff/.test(about) ? once(NAMES, n) : once(THINGS, n),
  ],
];

function textFor(
  { name, type }: Field,
  { format, pattern, minLength = 0, maxLength = 10_000 }: Json,
  n: number,
  about: string,
): string {
  if (type === "clock") return `${String(8 + (n % 10)).padStart(2, "0")}:${n % 2 ? "30" : "00"}`;
  if (type === "color")
    return `#${((n * 2_654_435 + 700_000) % 16_777_216).toString(16).padStart(6, "0")}`;
  if (pattern && !format) throw cant(about, name);
  const found = TEXTS.find(([like]) =>
    like.test(format === "email" ? "mail" : format === "uri" ? "url" : name),
  );
  const text = found?.[1](n, about) ?? (type === "longText" ? LINE : `${wordsOf(name)} ${n + 1}`);
  return text.padEnd(minLength, ".").slice(0, maxLength);
}
function numberFor(
  { minimum, exclusiveMinimum, maximum, exclusiveMaximum, multipleOf, type }: Json,
  n: number,
): number {
  const step = Math.max(multipleOf ?? 0, type === "integer" ? 1 : 0.5);
  const least = minimum ?? (exclusiveMinimum ?? 0.5) + step;
  const most = maximum ?? (exclusiveMaximum ?? least + 100) - step;
  const steps = Math.max(1, Math.floor((most - least) / step + 1e-9) + 1);
  return Number((least + ((n * 7) % steps) * step).toFixed(6));
}
const cant = (model: string, field: string): SawhorseError =>
  new SawhorseError(
    "invalid_input",
    `Nobody can guess ${field} of ${model}. Say it: sample(…, 20, { ${field}: (n) => … }).`,
  );

/** Each a day after the one before, and what comes later in the record an hour, or a day, after. */
function dayFor(type: string, n: number, place: number): string {
  const day = new Date(Date.now() + n * 86_400_000);
  if (type === "date") return new Date(+day + place * 86_400_000).toISOString().slice(0, 10);
  day.setUTCHours(9 + place, 0, 0, 0);
  return day.toISOString();
}

async function linkFor(field: Field, n: number, about: string, kept: Kept): Promise<unknown> {
  const { link = "", optional } = field;
  if (link === "stored-file" || link === about) {
    if (optional) return undefined;
    throw cant(about, field.name);
  }
  if (!kept.has(link)) {
    const other = modelNamed(link);
    const found = await other.list({ limit: 100 });
    kept.set(
      link,
      (found.length > 0 ? found : await sample(other, 3)).map(({ id }) => id),
    );
  }
  return at(kept.get(link)!, n);
}

/** A link, and a list of files as well: nobody can guess one, and not several. */
const leading = (field: Field): Field | undefined => {
  const link = field.link ?? field.fields?.[0]?.link;
  return link && (field.link || link === "stored-file") ? { ...field, link } : undefined;
};

/** Without the words that it may be left out. */
const wholeOf = (said: Json): Json => said["anyOf"]?.[0] ?? said;
type Kept = Map<string, string[]>;
/** Makes a value for any field, that fits what its schema says. */
async function valueFor(
  field: Field,
  said: Json,
  n: number,
  { model, kept }: { model: Model; kept: Kept },
): Promise<unknown> {
  const { name, type, options, fields: inner, optional } = field;
  const json = wholeOf(said);
  if (options) return at(options, n);
  const leads = leading(field);
  if (leads) return linkFor(leads, n, model.name, kept);
  const place = model.fields
    .filter((one) => one.type === "date" || one.type === "time")
    .indexOf(field);
  const known = SIMPLE[type]?.(json, n, Math.max(0, place));
  if (known !== undefined) return known;
  const next = (one: Field, form: Json, m = n) => valueFor(one, form, m, { model, kept });
  if (type === "list" && inner)
    return Promise.all([n, n + 1].map((m) => next(inner[0]!, json["items"], m)));
  if (inner) {
    const all = inner.map(async (one) => [one.name, await next(one, json["properties"][one.name])]);
    return Object.fromEntries(await Promise.all(all));
  }
  if (type !== "person" && type !== "other") return textFor(field, json, n, model.name);
  if (optional) return undefined;
  throw cant(model.name, name);
}
const SIMPLE: Readonly<Record<string, (json: Json, n: number, place: number) => unknown>> = {
  boolean: (_, n) => n % 3 === 1,
  number: numberFor,
  money: numberFor,
  date: (_, n, place) => dayFor("date", n, place),
  time: (_, n, place) => dayFor("time", n, place),
};

/** Makes records with values that fit, always the same ones: `sample(plant, 20, { ripe: true })`. What a link leads to is taken from what is there, or made. They belong to whoever asks. */
export async function sample<F extends z.ZodRawShape>(
  model: Model<F>,
  many = 1,
  said: Said<F> = {},
): Promise<Rows<F>> {
  const form: Json = model.schema["~standard"].jsonSchema.input({ target: "draft-2020-12" });
  const kept: Kept = new Map();
  const from = await model.count();
  const made: Rows<F> = [];
  for (let n = from; n < from + many; n++) {
    const values: Record<string, unknown> = {};
    for (const field of model.fields)
      if (!(field.name in said))
        values[field.name] = await valueFor(field, form["properties"][field.name], n, {
          model,
          kept,
        });
    for (const [key, one] of Object.entries(said))
      values[key] = typeof one === "function" ? one(n) : one;
    made.push((await model.create(values as Given<F>)) as Rows<F>[number]);
  }
  return made;
}
