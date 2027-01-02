import { z } from "zod";
import type { Schema } from "./action.ts";
import type { Model } from "./model.ts";

/** The kinds of field. A form, a table and the database each know what to do with every one. */
export type FieldType = (typeof TYPES)[number];
const TYPES = [
  "text",
  "longText",
  "number",
  "money",
  "boolean",
  "date",
  "time",
  "clock",
  "color",
  "choice",
  "link",
  "person",
  "file",
  "image",
  "position",
  "list",
  "other",
] as const;

/** What anybody needs to know of a field to draw it, store it or explain it. Plain data. */
export interface Field {
  readonly name: string;
  readonly label: string;
  readonly type: FieldType;
  readonly optional: boolean;
  readonly default?: unknown;
  readonly options?: readonly string[];
  /** Of a group, what is in it. Of a list, what each line is, as the only one. */
  readonly fields?: readonly Field[];
  /** The model a link leads to. */
  readonly link?: string;
  /** Of money: `"EUR"`, or the field of the same record that says it. */
  readonly currency?: string;
}

/** A place on the earth, in degrees. */
export interface Position {
  latitude: number;
  longitude: number;
}

/** The id of a record, that knows for the types what it leads to. */
export type Link<F extends z.ZodRawShape = any> = z.ZodString & { readonly leads?: F };

/**
 * Fields of a model or an input. Each is a Zod type.
 *
 * So `.optional()`, `.default(…)`, `.min(…)` and `.meta({ title: "Label" })` work.
 */
export const field = {
  text: () => z.string(),
  longText: () => z.string().meta({ kind: "longText" }),
  number: () => z.number(),
  /** In whole units: 12.5. With its currency, `money("EUR")`, it is shown so and has no more digits than that has. In many currencies: the field that says which, `money("currency")`. */
  money: (currency?: string) => {
    if (!currency) return z.number().meta({ kind: "money" });
    const amount = isCurrency(currency) ? z.number().multipleOf(smallest(currency)) : z.number();
    return amount.meta({ kind: "money", currency });
  },
  /** False unless something else is said. With `.optional()` it is empty until somebody answers, and only then yes or no. */
  boolean: () => yesOrNo(z.boolean().default(false)),
  /** `"2026-12-31"` */
  date: () => z.iso.date(),
  /** `"2026-12-31T18:00:00Z"` */
  time: () => z.iso.datetime({ offset: true }),
  /** An hour of the day: `"17:30"` */
  clock: () =>
    z
      .string()
      .regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, "An hour is written like 17:30.")
      .meta({ kind: "clock" }),
  /** `"#0a7d4f"` */
  color: () =>
    z
      .string()
      .regex(/^#[\da-f]{6}$/i, "A color is written like #0a7d4f.")
      .meta({ kind: "color" }),
  /** A place on the earth, in degrees: `{ latitude: 48.8584, longitude: 2.2945 }` */
  position: () =>
    z
      .object({
        latitude: z.number().min(-90).max(90),
        longitude: z.number().min(-180).max(180),
      })
      .meta({ kind: "position" }),
  choice: <const T extends string>(...options: [T, ...T[]]) => z.enum(options),
  /** The id of a record of another model: `field.link(bed)`, or its name where two lead to each other. When that one goes, this one goes too, or loses the link when it's optional. */
  link: <F extends z.ZodRawShape = any>(model: Model<F> | string): Link<F> =>
    z.string().meta({ kind: "link", link: typeof model === "string" ? model : model.name }),
  person: () => z.string().meta({ kind: "person" }),
  /** The id of a file that was sent. Whoever may read the record may have it. */
  file: () => z.string().meta({ kind: "file", link: "stored-file" }),
  image: () => z.string().meta({ kind: "image", link: "stored-file" }),
  list: <T extends z.ZodType>(of: T) => z.array(of),
};

/** Zod fills in a default below an `optional()` too, and then nobody can tell "no" from "not answered". */
function yesOrNo(made: z.ZodDefault<z.ZodBoolean>): typeof made {
  const { meta, describe } = made;
  return Object.assign(made, {
    optional: () =>
      made
        .unwrap()
        .meta({ ...made.meta() })
        .optional(),
    meta: (said?: z.core.GlobalMeta) => (said ? yesOrNo(meta(said)) : meta()),
    describe: (said: string) => yesOrNo(describe(said)),
  });
}

const isCurrency = (name: string): boolean => /^[A-Z]{3}$/.test(name);
const smallest = (currency: string): number => {
  const { maximumFractionDigits = 2 } = new Intl.NumberFormat("en", {
    style: "currency",
    currency,
  }).resolvedOptions();
  return Number(`1e-${maximumFractionDigits}`);
};

interface Json {
  type?: string;
  format?: string;
  title?: string;
  enum?: string[];
  default?: unknown;
  anyOf?: Json[];
  properties?: Record<string, Json>;
  required?: string[];
  items?: Json;
  kind?: FieldType;
  link?: string;
  currency?: string;
}

/** The fields of an input or a model, in the order they were written. Empty for a library that can't say. */
export function fieldsOf(schema: Schema | undefined): Field[] {
  const said = schema?.["~standard"].jsonSchema?.input({ target: "draft-2020-12" });
  return fieldsIn((said ?? {}) as Json);
}

const fieldsIn = ({ properties = {}, required = [] }: Json): Field[] =>
  Object.entries(properties).map(([name, json]) => {
    const inner = json.anyOf?.find(({ type }) => type !== "null") ?? json;
    const { title, link, currency, default: usual } = { ...inner, ...json };
    return {
      name,
      label: title ?? wordsOf(name),
      type: json.kind ?? typeOf(inner),
      optional: !required.includes(name) && usual === undefined,
      ...(usual !== undefined && { default: usual }),
      ...(inner.enum && { options: inner.enum }),
      ...given({ link, currency }),
      ...(inner.properties && { fields: fieldsIn(inner) }),
      ...(inner.items && {
        fields: fieldsIn({ properties: { value: inner.items }, required: ["value"] }),
      }),
    };
  });

/** The files in a value of this field: itself, in the lines of a list, in the parts of a group, by their address in a formatted text. */
export const filesIn = ({ type, link, fields = [] }: Field, value: any): string[] => {
  if (value === null || value === undefined) return [];
  if (link) return link === "stored-file" ? [value] : [];
  if (/^(formatted|illustrated)$/.test(type))
    return [...value.matchAll(/\/api\/files\/([\w-]+)/g)].map(([, id]) => id!);
  // A list of pairs says nothing of what is in it, and no file can be in one.
  if (type === "list") return value.flatMap((it: any) => fields.flatMap((of) => filesIn(of, it)));
  return fields.flatMap((one) => filesIn(one, value[one.name]));
};

/** Only what was said. */
const given = (all: object): Partial<Field> =>
  Object.fromEntries(Object.entries(all).filter(([, value]) => value !== undefined));

/** "bothSides" and "both-sides" are "Both sides". */
export function wordsOf(name: string): string {
  const words = name
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[-_]/g, " ")
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function typeOf({ kind, type, format, enum: options }: Json): FieldType {
  if (kind) return kind;
  if (options) return "choice";
  if (type === "string")
    return format === "date" ? "date" : format === "date-time" ? "time" : "text";
  if (type === "number" || type === "integer") return "number";
  if (type === "boolean") return "boolean";
  return type === "array" ? "list" : "other";
}
