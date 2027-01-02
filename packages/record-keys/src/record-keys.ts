import { join } from "node:path";
import { SawhorseError, type AddOn, type Model } from "sawhorse";
import { hashOf, LOOKS, make, type NewKey, type RecordKey } from "./make.ts";
import { COLUMNS, TABLES, triggerOn } from "./tables.ts";
import { tooMany } from "./wrong.ts";

/** Keys that belong to a record, for what calls by itself. A model says `keys: true`, an action `by: sensor`. */
export const recordKeys = (): AddOn => ({
  name: "record-keys",
  react: "@sdk-e/sawhorse-record-keys/react",
  words: join(import.meta.dirname, "../words"),
  asks: whoOf,
  begin: ({ machine, things, fits }) => {
    const withKeys = () =>
      things()
        .map(({ made }) => made)
        .filter((made): made is Model => made.kind === "model" && Boolean((made as Model).keys));
    return {
      ready: async () => {
        await machine.rows(TABLES);
        for (const { name } of withKeys()) await machine.rows(triggerOn(name));
      },
      answer: async (request, whoAsks) => {
        const [name, id = ""] = new URL(request.url).pathname.split("/").slice(3);
        const made = withKeys().find((one) => one.name === name);
        const by = await whoAsks();
        if (!made?.keys || by.agent || !(await fits(by, made, id, made.keys)))
          throw new SawhorseError(
            "not_found",
            "There is no such record whose keys you look after.",
          );
        if (request.method !== "POST")
          return Response.json(await machine.rows(SHOWN, [made.name, id]));
        const said = (await request.json()) as Said;
        if (!said.key) mustBeFresh(by);
        return Response.json(await changed(machine, made.name, id, by.who, said));
      },
    };
  },
});

type Here = Parameters<NonNullable<AddOn["asks"]>>[1];
type Machine = Here["machine"];
type Sender = NonNullable<Awaited<ReturnType<NonNullable<AddOn["asks"]>>>>;

/** Who gets hold of an open screen can't take a key along: making one wants a sign-in of the last ten minutes. */
function mustBeFresh({ since }: { since?: Date | undefined }): void {
  if (since && Date.now() - since.getTime() < 600_000) return;
  throw new SawhorseError("sign_in.again", "Sign in once more for this.", { status: 403 });
}

/** Whose key came with this request, or nothing when it is no key of a record. What it may do is looked up by its model. */
async function whoOf(request: Request, { machine, address }: Here): Promise<Sender | undefined> {
  const key = request.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  if (!LOOKS.test(key)) return undefined;
  const hash = hashOf(key);
  const found = await tooMany(hash, address, () =>
    machine.rows<{ who: string; agent: string }>("select * from record_keys.find($1)", [hash]),
  );
  if (found) return { ...found, actions: [] };
  throw new SawhorseError("unauthenticated", "This key isn't good, or not any more.");
}

/** The keys of a record, each with what it did last, when that is among the newest hundred. */
const SHOWN = `with newest as (select id, name, trouble, agent from sawhorse.every_call
    where who = record_keys.who($1, $2) and parent is null order by id desc limit 100)
  select ${COLUMNS}, (select jsonb_build_object('name', n.name, 'trouble', n.trouble) from newest n
    where n.agent = 'key:' || k.id order by n.id desc limit 1) as last
  from record_keys.key k where model = $1 and record = $2 order by made desc`;

const DO: Readonly<Record<string, string>> = {
  stop: "stopped = now()",
  go: "stopped = null",
  end: "ended = now(), hash = null",
};
/** With `key` and `do` one is changed, with `name` one is made. */
type Said = Partial<NewKey> & { key?: string; do?: string };

/** That it happened is written down, and by whom. The key itself never is. */
async function changed(
  { rows }: Machine,
  model: string,
  id: string,
  who: string | null,
  said: Said,
) {
  const { key, name = "", until, do: what = "make" } = said;
  const set = DO[what];
  if (Boolean(key) !== Boolean(set))
    throw new SawhorseError("invalid_input", 'Send { "key": "…", "do": "stop" }, "go" or "end".');
  const text = `update record_keys.key set ${set} where model = $1 and record = $2 and id = $3 and ended is null returning ${COLUMNS}`;
  const now = key
    ? (await rows<RecordKey>(text, [model, id, key]))[0]
    : await make(rows, model, id, { name, until, by: who });
  if (!now) throw new SawhorseError("not_found", "There is no such key, or it has ended.");
  const about = JSON.stringify({ model, record: id, name: now.name });
  const note = "select sawhorse.note($1, gen_random_uuid()::text, $2, $3, null, 'done')";
  await rows(note, [`${what}-key`, about, who]);
  return now;
}
