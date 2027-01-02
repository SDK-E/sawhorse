import { randomBytes } from "node:crypto";
import { join } from "node:path";
import { action, asProject, SawhorseError, sql, z, type Action, type AddOn } from "sawhorse";
import type { CalendarFeed } from "./feed.ts";
import { icsOf, reply } from "./file.ts";
import { calendarKey } from "./models.ts";

/** What people can follow. */
export interface CalendarFeedsOptions {
  feeds: readonly CalendarFeed[];
}

/** A guest who owns nothing: what stands at the open address is what anybody may see. */
type Asker = { who: string | null };
const STRANGER: Asker = { who: "guest:calendar" };
/** How long the open one is used again, in milliseconds: thousands may follow it. */
const FRESH = 60_000;
const gone = (): Error => new SawhorseError("not_found", "There is no such calendar.");

/** The secret address of whoever asks. A new one ends the old one. */
const addressing = (feeds: CalendarFeedsOptions["feeds"], url: string) =>
  action({
    name: "calendar-address",
    description: "Gives somebody the secret address of their own calendar, or a new one",
    roles: ["user"],
    inputSchema: z.object({ calendar: z.string(), renew: z.boolean().default(false) }),
    execute: async ({ calendar, renew }, { who }) => {
      if (!feeds.some(({ name }) => name === calendar)) throw gone();
      const mine = { calendar, owner: who! };
      const key = await asProject(async () => {
        // Two windows that open at once wait for each other, and get the same one.
        await sql("select from pg_advisory_xact_lock(hashtext('calendar-address'), hashtext($1))", [
          mine.owner,
        ]);
        const [had] = await calendarKey.list({ where: mine });
        if (had && !renew) return had.key;
        return (await calendarKey.put({ ...mine, key: randomBytes(24).toString("base64url") })).key;
      });
      return { url: `${url}/api/calendar-feeds/${key}/${calendar}.ics` };
    },
  });

/** `/shifts.ics` for everybody, `/shifts/<id>.ics` one of them, `/<key>/shifts.ics` somebody's own. */
/** Who asks. The key of a program gets in only with one of these names. */
type WhoAsks = (
  ...may: string[]
) => ReturnType<Parameters<NonNullable<Awaited<ReturnType<AddOn["begin"]>>["answer"]>>[1]>;
const PLACE = /^\/api\/calendar-feeds\/(?:([\w-]+)\/)?([\w-]+)\.ics$/;

const RIGHTS = "select coalesce(cardinality(sawhorse.roles($1)), 0) as many";
type Here = Parameters<AddOn["begin"]>[0];
/** Makes each file, with the rights of whoever it is for. */
function filesOf({ machine, url, show }: Here) {
  const kept = new Map<string, { until: number; text: Promise<string> }>();
  const fileFor = (feed: CalendarFeed, by: Asker, id?: string) =>
    machine.read(by, async () => {
      const events = await feed.events(id);
      if (id && !events.length) throw gone();
      return icsOf(feed, events, url);
    });
  /** Whoever left, or was locked out, has no rights any more: their address ends with them. */
  const isHere = async (who: string): Promise<boolean> =>
    (await machine.rows<{ many: number }>(RIGHTS, [who]))[0]!.many > 0;
  return {
    forOne: fileFor,
    forAll: (feed: CalendarFeed) => {
      const had = kept.get(feed.name);
      if (had && had.until > Date.now()) return had.text;
      const text = fileFor(feed, STRANGER);
      // While one builds, a change is seen at once.
      kept.set(feed.name, { until: Date.now() + (show ? 0 : FRESH), text });
      text.catch(() => kept.delete(feed.name));
      return text;
    },
    forKey: async (feed: CalendarFeed, key: string) => {
      const where = { key, calendar: feed.name };
      const [found] = await machine.read({ who: null }, () => calendarKey.list({ where }));
      const who = found?.owner;
      if (!who || !(await isHere(who))) throw gone();
      return fileFor(feed, { who });
    },
  };
}

/** People follow what stands in a project in their own calendar app, and it stays true by itself. */
export function calendarFeeds({ feeds }: CalendarFeedsOptions): AddOn {
  const named = (name = "") => feeds.find((one) => one.name === name);
  return {
    name: "calendar-feeds",
    words: join(import.meta.dirname, "../words"),
    begin: (here) => {
      const { forOne, forAll, forKey } = filesOf(here);
      return {
        things: [calendarKey, addressing(feeds, here.url)] as Action[],
        async answer(request, whoAsks: WhoAsks) {
          const [, before, last] = PLACE.exec(new URL(request.url).pathname) ?? [];
          const single = named(before);
          const feed = single ?? named(last);
          if (!/^(GET|HEAD)$/.test(request.method) || !feed) throw gone();
          const send = (text: string, more: Record<string, string>) => reply(text, request, more);
          if (single) {
            const by = await whoAsks(`calendar-${feed.name}`);
            if (by.actions && !by.actions.includes(`calendar-${feed.name}`))
              throw new SawhorseError("forbidden", `This key is not for calendar-${feed.name}.`);
            return send(await forOne(feed, by, last), {
              "cache-control": "private, no-store",
              "content-disposition": `attachment; filename="${feed.name}.ics"`,
            });
          }
          if (before)
            return send(await forKey(feed, before), { "cache-control": "private, no-cache" });
          return send(await forAll(feed), { "cache-control": "public, max-age=60" });
        },
      };
    },
  };
}
