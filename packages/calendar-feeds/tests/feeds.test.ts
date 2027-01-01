import { expect, test } from "vitest";
import { calendarFeed } from "../src/index.ts";
import { build, day, meeting, readBy, shift } from "./house.ts";

const club = await build();

test("everybody follows what everybody may see, in whole days", async () => {
  const id = await club.run(async () => {
    await meeting.create({ about: "Long ago", day: day(-120) });
    await meeting.create({ about: "No day yet" });
    await meeting.create({ about: "Summer camp", day: day(10), until: day(12), off: true });
    return (await meeting.create({ about: "First evening", day: day(3) })).id;
  });
  const answer = await club.ask("meetings.ics");
  expect(answer.headers.get("content-type")).toBe("text/calendar; charset=utf-8");
  const { name, events } = await readBy(answer);
  expect(name).toBe("The club meets");
  // A calendar wants the day after the last one.
  expect(events.map(({ summary, start, end, status }) => [summary, start, end, status])).toEqual([
    ["First evening", day(3), day(4), undefined],
    ["Summer camp", day(10), day(13), "CANCELLED"],
  ]);
  expect(events[0]).toMatchObject({
    uid: `meetings-${id}@club.example`,
    url: `https://club.example/meetings/${id}`,
  });
});

test("nothing of anybody stands at the open address", async () => {
  await club.run(() => shift.create({ place: "North door", start: `${day(1)}T18:00:00Z` }));
  expect((await readBy(await club.ask("shifts.ics"))).events).toEqual([]);
  // Nor for somebody who is signed in: the open one is the same for all.
  expect((await readBy(await club.ask("shifts.ics", { who: "ana" }))).events).toEqual([]);
});

test("a person has an address of their own, until they end it or leave", async () => {
  await club.run(() => shift.create({ place: "South", start: `${day(2)}T08:00:00Z` }), "ben");
  const { url } = await club.press("calendar-address", { calendar: "shifts" }, "ana");
  expect(await club.press("calendar-address", { calendar: "shifts" }, "ana")).toEqual({ url });
  // Two windows that open at once get the same one.
  const both = [1, 2].map(() => club.press("calendar-address", { calendar: "meetings" }, "ana"));
  const [one, other] = await Promise.all(both);
  expect(one).toEqual(other);
  // No cookie comes along: a calendar app is a guest.
  expect((await readBy(await club.ask(url))).events).toMatchObject([
    {
      summary: "Shift",
      location: "North door",
      description: "Bring your key,\nand gloves; thanks",
      start: `${day(1)}T18:00:00Z`,
      end: `${day(1)}T19:30:00Z`,
    },
  ]);
  expect((await club.ask(url.replace("shifts.ics", "meetings.ics"))).status).toBe(404);

  const next = await club.press("calendar-address", { calendar: "shifts", renew: true }, "ana");
  expect(next.url).not.toBe(url);
  expect((await club.ask(url)).status).toBe(404);
  expect((await club.ask(next.url)).status).toBe(200);
  await club.leaves("ana");
  expect((await club.ask(next.url)).status).toBe(404);
  await club.leaves("nobody");
});

test("one event alone is for who may see it", async () => {
  const start = `${day(5)}T10:00:00Z`;
  const { id } = await club.run(() => shift.create({ place: "Roof", start, end: start }));
  const answer = await club.ask(`shifts/${id}.ics`, { who: "ana" });
  expect(answer.headers.get("content-disposition")).toBe('attachment; filename="shifts.ics"');
  expect((await readBy(answer)).events).toMatchObject([{ location: "Roof" }]);
  expect((await club.ask(`shifts/${id}.ics`, { who: "ben" })).status).toBe(404);
  const key = (actions: string[]) => club.ask(`shifts/${id}.ics`, { who: "ana", actions });
  expect((await key(["something-else"])).status).toBe(403);
  expect((await key(["calendar-shifts"])).status).toBe(200);
});

test("who asks again hears that nothing is new, and then what is", async () => {
  const { url } = await club.press("calendar-address", { calendar: "shifts" }, "ben");
  const etag = (await club.ask(url)).headers.get("etag")!;
  const again = { headers: { "if-none-match": etag } };
  expect((await club.ask(url, again)).status).toBe(304);
  await club.run(() => shift.create({ place: "East", start: `${day(6)}T08:00:00Z` }), "ben");
  expect((await club.ask(url, again)).status).toBe(200);
});

test("what isn't there is said", async () => {
  for (const path of ["birthdays.ics", "shifts", "shifts/none.ics", "wrong-key/shifts.ics"])
    expect((await club.ask(path)).status).toBe(404);
  await expect(club.press("calendar-address", { calendar: "birthdays" }, "ana")).rejects.toThrow(
    "There is no such calendar.",
  );
  expect(() =>
    calendarFeed({ name: "a b", title: "", of: meeting, from: "day", item: () => ({ title: "" }) }),
  ).toThrow("Name a calendar with letters, digits and dashes.");
});
