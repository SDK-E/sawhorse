import { people, SawhorseError, sql, z } from "sawhorse";
import type { AddOn } from "sawhorse";
import { deskFor, type Asker, type Desk } from "./desk.ts";
import { tidying, type Here } from "./keep.ts";
import { live } from "./live.ts";
import * as tables from "./tables.ts";

type Addition = Awaited<ReturnType<AddOn["begin"]>>;

const PLACE = { of: z.string(), record: z.string(), field: z.string() };
const change = z.string().min(1).max(1_000_000);
/** What a page sends, by the end of the address. */
const SENT = {
  /** What somebody wrote. `leaving`: they close the page, so the record is changed at once. */
  write: z.object({ ...PLACE, change: change.optional(), leaving: z.boolean().default(false) }),
  /** What brings in `words`, which the record got elsewhere when the text said `before`. */
  take: z.object({ ...PLACE, change, words: z.string(), before: z.string() }),
  /** A picture that somebody puts there. */
  picture: z.object({ ...PLACE, file: z.string().max(100) }),
  /** Where somebody is in the text. */
  here: z.object({ ...PLACE, change: z.string().max(3000) }),
};
const nameOf = async (who: string): Promise<string> =>
  (await people(who).catch(() => []))[0]?.name ?? "";

/** What each of them does. */
const doingAt = ({ machine, keep, wordsIn, look, tell, follow }: Desk) => ({
  async write({ change: said, leaving, ...place }: z.infer<typeof SENT.write>, { who }: Asker) {
    if (said) {
      (await import("./merge.ts")).joined([said]); // or nobody could open the text any more
      const values = [place.of, place.record, place.field, said];
      const [step] = await machine.rows<{ id: string; n: number }>(tables.WRITE, values);
      if (!step) throw new SawhorseError("conflict", "So much can't be written at once.");
      await follow(step, said, who);
    }
    if (leaving) await machine.start(keep, { text: (await look(place)).id }, { who });
  },
  async take({ change: said, words, before, ...place }: z.infer<typeof SENT.take>, by: Asker) {
    if ((await wordsIn(place, by)) !== words) return; // it was changed once more: the page looks again
    const { id, base } = await look(place);
    const { joined } = await import("./merge.ts");
    const values = [id, said, words, joined(base ? [base, said] : [said]), before, base];
    const [step] = await machine.rows<{ id: string; n: number }>(tables.TAKE, values);
    if (step) await follow(step, said, by.who);
  },
  async picture({ file, of, record, field }: z.infer<typeof SENT.picture>, by: Asker) {
    const [seen] = await machine.read(by, () => sql(tables.SEEN, [file]));
    if (!seen) throw new SawhorseError("not_found", "There is no such file.");
    await machine.rows(tables.SHOWS, [of, record, field, file]);
  },
  async here({ change: said, ...place }: z.infer<typeof SENT.here>, by: Asker) {
    const who = by.who ?? "guest";
    const name = await machine.read(by, () => nameOf(who));
    const { named } = await import("./merge.ts");
    await tell((await look(place)).id, { here: named(said, who, name) });
  },
});

/** What lets several people write in one text: its addresses, and what brings the text back into the record. */
export function sharing(here: Here): Addition {
  const { machine } = here;
  const desk = deskFor(here);
  const doing = doingAt(desk);
  return {
    things: [desk.keep, tidying(here)],
    ready: () => machine.rows(tables.TABLES),
    async answer(request, whoAsks) {
      const by = await whoAsks();
      const { pathname, searchParams } = new URL(request.url);
      const what = pathname.split("/").at(-1)!;
      if (by.agent) throw new SawhorseError("forbidden", "This is for people on a page.");
      if (request.method === "GET") {
        const place = read(z.object(PLACE), Object.fromEntries(searchParams));
        const now = await desk.wordsIn(place, by);
        await machine.rows(tables.OPEN, [place.of, place.record, place.field]);
        if (what === "live") return live(desk, place, by, request.signal);
        return Response.json({ ...(await desk.look(place)), now });
      }
      if (!(what in SENT)) throw new SawhorseError("not_found", "There is nothing here.");
      const kind = what as keyof typeof SENT;
      const sent = read(SENT[kind] as z.ZodType<any>, await request.json().catch(() => null));
      await desk.wordsIn(sent, by);
      await doing[kind](sent, by);
      return Response.json({});
    },
  };
}

function read<T>(schema: z.ZodType<T>, sent: unknown): T {
  const { success, data, error } = schema.safeParse(sent);
  if (success) return data;
  throw new SawhorseError("invalid_input", z.prettifyError(error));
}
