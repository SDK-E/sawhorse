import { SawhorseError, z } from "sawhorse";
import { counting, type Line, type Whom } from "./counts.ts";
import type { Open } from "./may.ts";
import { fill, namesIn, type Words } from "./words.ts";

/** What one may say about a setting. Nothing is needed. */
export interface SettingOptions<By extends string = never, Public extends Open = Open> {
  /** What people read. Left out: made from its name. */
  title?: string;
  /** What it does, for whoever changes it. */
  description?: string;
  /** Under which words it stands: "Prices". */
  section?: string;
  /** For whom it may differ: `["country", "person"]`. When two fit, the later one wins. */
  by?: readonly By[];
  /** Pages may have it too: `true` for everybody, `"signed-in"`, or `"role:keeper"` for people with this role. Left out: only the server. */
  public?: Public;
  /** A change waits for a yes: of whoever asks for it, or of somebody with this role. */
  needsApproval?: boolean | string;
  /** Its name before, so that what was changed moves along. */
  was?: string;
}
type Who = "person" | "organization";
/** Something known of `person` in `organization`. Either of the two may be missing. */
export type Finds = Readonly<Record<string, (asks: Whom) => string | undefined>>;
/** What the code must say, so that the exceptions made in the admin can count. */
type Asks<By extends string> = Record<Exclude<By, Who>, string | null | undefined> &
  ([Extract<By, Who>] extends [never] ? unknown : { who: string | null });
type Given<By extends string> = [By] extends [never] ? [] : [asks: Asks<By>];

/** A value of the project. The code has how it comes, an administrator changes it. */
export class Setting<T = unknown, By extends string = string, Public extends Open = Open> {
  readonly schema: z.ZodType<T>;
  readonly options: SettingOptions<By, Public> & { by: readonly string[] };
  /** How it comes. */
  readonly usual: T;
  /** What the file calls it. The add-on writes it here. */
  name = "";
  /** What is known of whoever asks. The add-on writes it here. */
  find: Finds = {};
  /** The newest first. Nothing until they were read once. */
  lines: readonly Line[] | undefined;

  constructor(schema: z.ZodType<T>, options: SettingOptions<By, Public>) {
    const usual = schema.safeParse(undefined);
    if (!usual.success)
      throw new SawhorseError("not_configured", "A setting needs how it comes: .default(…).");
    this.schema = schema;
    this.options = { by: [], ...options };
    this.usual = usual.data;
  }

  /** The value now, from memory: nothing to wait for. */
  get(...[asks]: Given<By>): T {
    const { who, ...rest } = { ...(asks as Whom) };
    const [person, organization] = who?.split("@") ?? [];
    const [first] = this.counting({ ...rest, person, organization });
    return first ? (first.value as T) : this.usual;
  }

  counting(asks: Whom, at = Date.now()): Line[] {
    const found = Object.entries(this.find).map(([name, of]) => [name, asks[name] ?? of(asks)]);
    const whom = { ...asks, ...Object.fromEntries(found) };
    if (this.lines) return counting(this.lines, this.options.by, whom, at);
    const how = "Read it inside execute, not at the top of a file, and give all to settings(…).";
    throw new SawhorseError("not_configured", `"${this.name}" isn't known yet. ${how}`);
  }

  take(lines: readonly Line[]): void {
    this.lines = lines.map((line) => ({
      ...line,
      setting: this.name,
      until: line.until ?? Infinity,
      scope: JSON.stringify([line.whom, !!line.share]),
      unfit: line.usual ? undefined : this.wrongOf(line.value),
    }));
  }

  /** What is wrong with a value, and where. Lines are counted from one. */
  wrongOf(value: unknown): string | undefined {
    const issues = this.schema.safeParse(value).error?.issues;
    return issues?.map(({ path, message }) => [...path.map(place), message].join(": ")).join(" ");
  }
}

const place = (part: PropertyKey): string =>
  typeof part === "number" ? `Line ${part + 1}` : String(part);

/** Something that can be changed while the project runs: `setting(field.number().default(12), { title: "Seats" })`. */
export const setting = <T, const By extends string = never, const Public extends Open = false>(
  schema: z.ZodType<T>,
  options: SettingOptions<By, Public> = {},
): Setting<T, By, Public> => new Setting(schema, options);

type Languages = Readonly<Record<string, string>>;
export const inLanguage = (all: Languages, language?: string | null): string =>
  all[language ?? ""] || all[language?.split("-")[0] ?? ""] || Object.values(all)[0]!;
/** Words of the project, in its languages. */
export class Text<By extends string = string, Public extends Open = Open> extends Setting<
  Languages,
  By,
  Public
> {
  /** The words in this language, or in the first one: `hello.say("fr", { name })`. */
  say(language: string | null | undefined, words?: Words, ...asks: Given<By>): string {
    return fill(inLanguage(this.get(...asks), language), words);
  }
}

/** Words that can be changed while the project runs, in each language: `text({ en: "Hello {name}", fr: "Bonjour {name}" })`. */
export function text<const By extends string = never, const Public extends Open = false>(
  words: Languages,
  options: SettingOptions<By, Public> = {},
): Text<By, Public> {
  const known = [...new Set(Object.values(words).flatMap(namesIn))];
  const names = new Intl.DisplayNames("en", { type: "language" });
  const one = z.string().superRefine((typed, { addIssue }) => {
    const strange = namesIn(typed).find((name) => !known.includes(name));
    const list = known.map((name) => `{${name}}`).join(", ") || "nothing in braces";
    if (strange) addIssue(`{${strange}} means nothing here. There is ${list}.`);
  });
  const languages = Object.keys(words).map((code) => {
    const title = names.of(code) ?? code;
    return [code, one.meta({ kind: "longText", title })] as const;
  });
  return new Text(z.object(Object.fromEntries(languages)).default(words), options);
}
