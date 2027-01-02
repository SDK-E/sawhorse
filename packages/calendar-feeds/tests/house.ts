import { createMachine, field, model, type Action, type Model } from "@sdk-e/sawhorse-core";
import ICAL from "ical.js";
import { SawhorseError, type AddOn } from "sawhorse";
import { calendarFeed, calendarFeeds } from "../src/index.ts";

type Here = Parameters<AddOn["begin"]>[0];
const SITE = "https://club.example";

/** Everybody sees when the club meets. */
export const meeting = model({
  name: "meeting",
  fields: {
    about: field.text(),
    day: field.date().optional(),
    until: field.date().optional(),
    off: field.boolean(),
  },
  read: "everybody",
  write: "everybody",
});
/** A shift is for whoever has it. */
export const shift = model({
  name: "shift",
  fields: { place: field.text(), start: field.time(), end: field.time().optional() },
  read: "own",
});

const meetings = calendarFeed({
  name: "meetings",
  title: "The club meets",
  of: meeting,
  from: "day",
  to: "until",
  item: ({ id, about, off }) => ({ title: about, page: `/meetings/${id}`, cancelled: off }),
});
const shifts = calendarFeed({
  name: "shifts",
  title: "Shifts",
  of: (these) => shift.list(these),
  from: "start",
  to: "end",
  minutes: 90,
  item: async ({ place }) => ({
    title: "Shift",
    place,
    text: "Bring your key,\nand gloves; thanks",
  }),
});

/** The club with both calendars, put together as the framework does it. */
export async function build() {
  const known = new Map<string, Action | Model>(
    [meeting, shift].map((one) => [one.name, one as Model]),
  );
  const machine = await createMachine({
    database: "file:",
    find: (name) => known.get(name) as Action,
  });
  const leaves = (who: string) =>
    machine.rows(`create or replace function sawhorse.roles(who text, agent text default null)
      returns text[] language sql stable as $$ select case when who is null then '{project}'
      when who like 'guest:%' then '{guest}' when who = '${who}' then '{}' else '{user}' end::text[] $$`);
  await leaves("nobody");
  const here = { machine, name: "Club", url: SITE } as unknown as Here;
  const added = await calendarFeeds({ feeds: [meetings, shifts] }).begin(here);
  for (const one of added.things!) known.set(one.name, one);
  await machine.apply([...known.values()]);
  machine.work();
  let n = 0;
  const press = async (made: string | Action, input: unknown, who: string) => {
    const action = typeof made === "string" ? (known.get(made) as Action) : made;
    const started = await machine.start(action, input, { who });
    const { output, trouble } = await machine.settled(started.id);
    if (trouble) throw new Error(trouble);
    return output as any;
  };
  return {
    leaves,
    press,
    run: (execute: () => unknown, who = "ana") => {
      const made = { name: `work-${++n}`, kind: "action", execute } as unknown as Action;
      known.set(made.name, made);
      return press(made, null, who);
    },
    ask: async (path: string, { who = "guest:1", actions, headers = {} }: Asking = {}) => {
      const url = path.startsWith("http") ? path : `${SITE}/api/calendar-feeds/${path}`;
      const asked = async (...may: string[]) => (
        mayCome(actions, may),
        { who, actions, cookies: [] } as never
      );
      try {
        return await added.answer!(new Request(url, { headers }), asked);
      } catch (error) {
        if (!SawhorseError.is(error)) throw error;
        return error.toResponse();
      }
    },
  };
}
interface Asking {
  who?: string;
  actions?: string[];
  headers?: Record<string, string>;
}

/** What a calendar app makes of it: read by the library that Thunderbird uses. */
export async function readBy(answer: Response) {
  const whole = new ICAL.Component(ICAL.parse(await answer.text()));
  const events = whole.getAllSubcomponents("vevent").map((one) => {
    const { uid, summary, location, description, startDate, endDate } = new ICAL.Event(one);
    const said = (name: string) => one.getFirstPropertyValue(name)?.toString();
    return {
      uid,
      summary,
      location,
      description,
      start: startDate.toString(),
      end: endDate.toString(),
      url: said("url"),
      status: said("status"),
    };
  });
  return { name: whole.getFirstPropertyValue("x-wr-calname"), events };
}
/** So many days from now: `2027-01-05`. */
export const day = (many: number): string =>
  new Date(Date.now() + many * 86_400_000).toISOString().slice(0, 10);

/** As the framework does it: the key of a program gets in only with a name that the address says. */
function mayCome(actions: readonly string[] | undefined, may: string[]): void {
  if (actions && !actions.some((one) => may.includes(one)))
    throw new SawhorseError("forbidden", `This key is not for ${may.join(", ") || "this"}.`);
}
