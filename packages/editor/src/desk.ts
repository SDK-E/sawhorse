import { SawhorseError, sql } from "sawhorse";
import { keeping, modelOf, tableOf, type Here, type Place, type Text } from "./keep.ts";
import * as tables from "./tables.ts";

export type Asker = Parameters<Here["machine"]["read"]>[0] & { who: string | null };
/** What PostgreSQL carries at once. A longer change is fetched. */
const LONGEST = 7000;
/** For so long steps are collected before the record itself is changed. */
const KEEP = 10_000;

/** What all addresses of a shared text need: to look at it, and to tell the others. */
export interface Desk {
  machine: Here["machine"];
  keep: ReturnType<typeof keeping>;
  wordsIn: (place: Place, by: Asker) => Promise<string>;
  look: (place: Place) => Promise<Text>;
  tell: (id: string, news: object) => Promise<unknown>;
  follow: (step: { id: string; n: number }, said: string, who: string | null) => Promise<void>;
}
export function deskFor(here: Here): Desk {
  const { machine } = here;
  const keep = keeping(here);

  /** What the record says now. Only for who may change it. */
  const wordsIn = (place: Place, by: Asker): Promise<string> =>
    machine.read(by, async () => {
      const made = modelOf(here, place);
      const record = await made.get(place.record);
      const may = "select sawhorse.may_change($1, $2) as yes";
      const [can] = await sql<{ yes: boolean }>(may, [tableOf(place.of), place.record]);
      if (record && can?.yes) return String((record as any)[place.field] ?? "");
      throw new SawhorseError("not_found", `There is no such ${place.of} that you may change.`);
    });
  const look = async ({ of, record, field }: Place): Promise<Text> => {
    const text = (await machine.rows<Text>(tables.LOOK, [of, record, field]))[0];
    if (!text) throw new SawhorseError("not_found", "Nobody opened this text yet.");
    return text;
  };
  const tell = (id: string, news: object) =>
    machine.rows("select pg_notify('sawhorse_news', $1)", [
      JSON.stringify({ id: `editor:${id}`, news }),
    ]);

  /** Tells everybody who has the text open, and sees to it that the record follows. */
  async function follow({ id, n }: { id: string; n: number }, said: string, who: string | null) {
    await tell(id, { n, ...(said.length < LONGEST && { change: said }) });
    const due = new Date(Math.ceil((Date.now() + 1) / KEEP) * KEEP);
    await machine.start(keep, { text: id }, { who, due, key: `${id} ${due.getTime()}` });
  }
  return { machine, keep, wordsIn, look, tell, follow };
}
