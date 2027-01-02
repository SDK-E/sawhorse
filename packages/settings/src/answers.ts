import { SawhorseError, type AddOn } from "sawhorse";
import { whomIn, type Made } from "./change.ts";
import { standing, type Line, type Whom } from "./counts.ts";
import { describe } from "./describe.ts";
import { readersOf, type Outcome } from "./may.ts";
import { inLanguage, Text, type Setting } from "./setting.ts";
import type { Here, SettingsOptions } from "./settings.ts";
import { countries } from "./words.ts";

type Answer = NonNullable<Awaited<ReturnType<AddOn["begin"]>>["answer"]>;
export type One = Setting | Outcome;
type Options = Required<SettingsOptions>;
export type Whole = Awaited<ReturnType<typeof wholeOf>>;
export type Told = Whole["history"][number];

/** What pages ask: the public values as anybody, the rest as somebody who may change them. */
export const answers =
  (here: Here, made: Made, all: readonly One[], { roles, choices }: Options): Answer =>
  async (request, whoAsks) => {
    const { pathname, searchParams } = new URL(request.url);
    const [part, name] = pathname.split("/").slice(3);
    const asks = Object.fromEntries(searchParams);
    if (part === "values") {
      // Where guests may not come in, they still get the words of the page that says so.
      const asker = await whoAsks().catch(() => undefined);
      // The key of a program gets what everybody gets.
      const who = asker?.agent?.startsWith("key:") ? null : asker?.who;
      return Response.json(await valuesFor(here, all, { ...asks, who }));
    }
    // An agent or the key of a program has no business here.
    const { who, agent } = await whoAsks();
    const may = await Promise.all(roles.map((role) => here.having(role)));
    if (!who || agent || !may.flat().includes(who.split("@")[0]!))
      throw new SawhorseError("forbidden", `Only for people with the role ${roles.join(" or ")}.`);
    if (!name) return Response.json([...made.values()].map((one) => describe(here, one)));
    const one = made.get(name);
    if (!one) throw new SawhorseError("not_found", `There is no setting ${name}.`);
    return Response.json(await wholeOf(here, one, choices, asks));
  };

const ROLES = "select sawhorse.roles($1) as roles";
/** All that somebody is, as `public` has it. The database is only asked when a role counts: while it is away, pages still have their settings. */
async function readerOf({ machine }: Here, who: Whom[string], all: readonly One[]) {
  if (!who || who.startsWith("guest:")) return ["everybody"];
  const counts = all.some(({ options }) => String(options.public).includes("role:"));
  const [is] = counts ? await machine.rows<{ roles: string[] }>(ROLES, [who]) : [];
  return ["everybody", "signed-in", ...(is?.roles ?? []).map((role) => `role:${role}`)];
}

/** What a page of the project gets, and in how long something changes by itself. */
async function valuesFor(here: Here, all: readonly One[], { language, only, ...asks }: Whom) {
  const is = new Set<string>(await readerOf(here, asks["who"], all));
  const now = Date.now();
  const turns = all.flatMap(({ lines = [] }) => lines.flatMap(({ from, until }) => [from, until]));
  const [values, texts, closed]: Record<string, unknown>[] = [{}, {}, {}];
  for (const one of all) {
    const readers = readersOf(one.options.public);
    if (!readers.some((reader) => is.has(reader)))
      closed![one.name] = `is for ${readers.join(" or ") || "the server alone"}`;
    else if (only && !only.split(",").includes(one.name)) closed![one.name] = "isn't asked for";
    else if (one instanceof Text) texts![one.name] = inLanguage(one.get(asks as never), language);
    else values![one.name] = one.get(asks as never);
  }
  const next = Math.min(...turns.filter((at) => at > now), Infinity) - now;
  return { values, texts, next, ...(here.show && { closed }) };
}

type Option = { value: string; label: string };
const PLACES = `select id as value, name as label from people.organization order by name`;
/** What there is to pick for each word. For a person there is no list. */
async function knownFor({ machine }: Here, { by }: Setting["options"], more: Options["choices"]) {
  const known: Record<string, readonly Option[]> = {};
  for (const name of by)
    if (name === "country") known[name] = countries();
    else if (name === "organization") known[name] = await machine.rows<Option>(PLACES);
    else if (more[name]) known[name] = more[name].map((value) => ({ value, label: value }));
  return known;
}

/** One with all its changes in words, what counts for each, and what counts for whom one asks about. */
async function wholeOf(here: Here, one: Setting, choices: Options["choices"], asked: Whom) {
  const { at, ...asks } = asked;
  const { lines = [], options, usual } = one;
  const known = await knownFor(here, options, choices);
  const now = new Set(standing(lines, Date.now()));
  const mailOf = async (id: string) => (await here.emailOf(id)) ?? "somebody";
  const wordFor = async ([name, value]: [string, unknown]) =>
    known[name]?.find((option) => option.value === value)?.label ??
    (name === "person" ? mailOf(String(value)) : `${name} ${String(value)}`);
  const tell = async (line: Line) => {
    const { by, whom, share } = line;
    const words = await Promise.all(Object.entries(whom).map(wordFor));
    const people = [...words, ...(share ? [`${share} in 100 people`] : [])].join(", ");
    const state = stateOf(line, now);
    return { ...line, people: people || "Everybody", state, by: by ? await mailOf(by) : "" };
  };
  const history = await Promise.all(lines.map(tell));
  const came = { id: "", people: "Everybody", value: usual } as (typeof history)[number];
  const counts = history.filter((line) => line.state === "Counts" && !line.usual);
  const fits = one.counting(await whomIn(here, one, asks), at ? Date.parse(at) : Date.now());
  return {
    ...describe(here, one),
    known,
    history,
    counts: counts.some(({ people }) => people === came.people) ? counts : [came, ...counts],
    why: [...fits.map(({ id }) => history.find((line) => line.id === id)!), came],
  };
}

function stateOf(line: Line, now: ReadonlySet<Line>): string {
  if (line.back) return "Taken back";
  if (line.unfit) return `No longer fits: ${line.unfit}`;
  if (line.from > Date.now()) return "Planned";
  if (line.until <= Date.now()) return "Over";
  return now.has(line) ? "Counts" : "Replaced";
}
