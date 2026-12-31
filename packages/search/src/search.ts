import { job, type AddOn, type Model } from "sawhorse";
import { reading } from "./documents.ts";
import { send, type Engine } from "./engine.ts";
import { find, searchIn, type Searched } from "./find.ts";
import { TABLES } from "./tables.ts";

/** What an owner may say about it. Nothing is needed. */
export interface SearchOptions {
  /** The page that shows a record, by the name of its model: `{ note: "/notes/:id" }`. Any of its fields can stand there. */
  pages?: Readonly<Record<string, string>>;
  /** For very many records: a search engine of its own. Left out: PostgreSQL alone. */
  engine?: Engine;
}
type Machine = Parameters<AddOn["begin"]>[0]["machine"];
/** Words that stand in no record any more, as after somebody was forgotten. */
const UNUSED =
  "delete from search.word where not exists (select from search.entry where words @@ to_tsquery('simple', quote_literal(word)))";
const GONE = "delete from search.entry where words = ''";
const WORDS = new Set(["text", "longText"]);

/** One search over all models that say `search: true`. */
export const search = ({ pages = {}, engine }: SearchOptions = {}): AddOn => ({
  name: "search",
  begin({ machine, things }) {
    return {
      things: [...reading(), ...jobsFor(machine, () => searchedIn(things, pages).values(), engine)],
      /** `/api/search?text=…&in=note,post&limit=10` */
      async answer(request, whoAsks) {
        const by = await whoAsks();
        const given = Object.fromEntries(new URL(request.url).searchParams);
        // The key of a program reads only the lists its person named.
        const may = [...searchedIn(things, pages).keys()].filter(
          (name) => !by.actions || by.actions.includes(`list-${name}`),
        );
        const wanted = given["in"]?.split(",") ?? may;
        const inside = { in: wanted.filter((name) => may.includes(name)) };
        const limit = Number(given["limit"]) || 20;
        const text = given["text"] ?? "";
        return Response.json(await machine.read(by, () => find(text, { ...inside, limit })));
      },
      async ready() {
        const all = searchedIn(things, pages);
        searchIn(all, engine);
        const begin = [...all.values()].map(({ model, fields }) => {
          const list = fields.map((name) => `'${name}'`).join(", ");
          return `perform search.follow('${model.name.replaceAll("-", "_")}', array[${list}]);`;
        });
        // Several programs may start at once: one makes the tables, the others wait.
        await machine.rows(`do $do$ begin perform pg_advisory_xact_lock(hashtext('search'));
          ${TABLES}
          ${begin.join("\n")}
          ${engine ? "create index if not exists entry_unsent on search.entry (model) where not sent;" : ""} end $do$`);
        for (const one of reading()) await machine.start(one, {}, { who: null });
      },
    };
  },
});

/** What runs beside it: once a day it forgets, and an engine hears each minute what changed. */
function jobsFor(machine: Machine, all: () => Iterable<Searched>, engine?: Engine) {
  const tidy = job({
    name: "search-tidy",
    schedule: "every day at 3:40",
    async execute() {
      await machine.rows(engine ? `${GONE} and sent` : GONE);
      await machine.rows(UNUSED);
    },
  });
  const tell = (by: Engine) =>
    job({ name: "search-send", schedule: "* * * * *", execute: () => send(machine, by, all()) });
  return engine ? [tidy, tell(engine)] : [tidy];
}

type Known = { name: string; kind: string; made: unknown };
function searchedIn(things: () => readonly Known[], pages: Readonly<Record<string, string>>) {
  const all = new Map<string, Searched>();
  for (const { kind, name, made } of things()) {
    const model = made as Model;
    if (kind !== "model" || !model.search) continue;
    const texts = model.fields.filter(({ type }) => WORDS.has(type)).map((one) => one.name);
    const fields = model.search === true ? texts : model.search;
    all.set(name, { model, fields, page: pages[name] });
  }
  return all;
}
