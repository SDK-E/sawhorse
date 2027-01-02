import { expect, test } from "vitest";
import {
  addTax,
  addWorkingDays,
  convertMoney,
  convertUnit,
  formatRepeat,
  freeSlots,
  isOpen,
  openTimes,
  overlaps,
  parseRRule,
  formatRRule,
  recurringDates,
  removeTax,
  setReader,
  toCents,
  weekNumber,
  type Repeat,
  workingDaysBetween,
} from "../src/index.ts";

const paris = {
  week: { 5: ["18:00-24:00"], 6: ["20:00-02:00"], 7: ["09:00-12:00", "12:00-14:00"] },
  except: { "2026-04-05": [] },
  zone: "Europe/Paris",
};

test("it is open by the clock of the place, after midnight and when the clocks change", () => {
  // The clocks go forward in the night to Sunday, 29 March 2026.
  const all = openTimes(paris, { from: "2026-03-28", to: "2026-03-29" });
  expect(all).toEqual([
    { from: "2026-03-28T19:00:00.000Z", to: "2026-03-29T01:00:00.000Z" },
    { from: "2026-03-29T07:00:00.000Z", to: "2026-03-29T12:00:00.000Z" },
  ]);
  expect(isOpen(paris, "2026-03-29T00:30:00Z")).toBe(true);
  expect(isOpen(paris, "2026-03-29T12:00:00Z")).toBe(false);
  expect(openTimes(paris, { from: "2026-04-05T07:00:00Z", to: "2026-04-05" })).toEqual([]);
  // Only the part that somebody asked for, and the evening before reaches into it.
  expect(openTimes(paris, { from: "2026-04-11T21:00:00Z", to: "2026-04-11T22:00:00Z" })).toEqual([
    { from: "2026-04-11T21:00:00Z", to: "2026-04-11T22:00:00Z" },
  ]);
  expect(openTimes(paris, { from: "2026-04-12", to: "2026-04-12" })[0]?.to).toBe(
    "2026-04-12T00:00:00.000Z",
  );
});

test("free times keep to the opening's own rhythm and leave a pause around what is taken", () => {
  const hours = { week: { 1: ["09:00-12:00"] }, zone: "UTC" };
  const starts = (more: object) =>
    freeSlots(hours, { from: "2027-01-04", to: "2027-01-04", minutes: 30, ...more }).map(
      ({ from }) => from.slice(11, 16),
    );
  const busy = [{ from: "2027-01-04T10:10:00Z", to: "2027-01-04T10:30:00Z" }];
  expect(starts({ busy })).toEqual(["09:00", "09:30", "10:30", "11:00", "11:30"]);
  expect(starts({ busy, pause: 15 })).toEqual(["09:00", "11:00", "11:30"]);
  expect(starts({ minutes: 60, step: 30, from: "2027-01-04T10:20:00Z" })).toEqual([
    "10:30",
    "11:00",
  ]);
  // A whole day off.
  expect(starts({ busy: [{ from: "2027-01-04", to: "2027-01-04" }] })).toEqual([]);
  expect(() => starts({ step: 0 })).toThrow("more than 0");
  expect(() => isOpen({ week: { 1: ["9-12"] }, zone: "UTC" }, "2027-01-04T10:00:00Z")).toThrow(
    'Write "09:00-12:30"',
  );
});

const at = (from: string, to: string) => ({ from, to });

test("times that only touch don't overlap, dates that share a day do", () => {
  const nine = at("2027-01-04T09:00:00Z", "2027-01-04T10:00:00Z");
  expect(overlaps(nine, at("2027-01-04T11:00:00+01:00", "2027-01-04T12:00:00+01:00"))).toBe(false);
  expect(overlaps(nine, at("2027-01-04", "2027-01-04"))).toBe(true);
});

test("working days, whichever way and in another week", () => {
  expect(addWorkingDays("2026-12-28", -1, { holidays: ["2026-12-25"] })).toBe("2026-12-24");
  expect(addWorkingDays("2026-12-31", 1, { weekdays: [7, 1, 2, 3, 4] })).toBe("2027-01-03");
  const holidays = [{ date: "2026-12-25", name: "Christmas Day" }, "2027-01-01"];
  expect(workingDaysBetween("2026-12-24", "2027-01-01", { holidays })).toBe(4);
  expect(workingDaysBetween("2026-12-31", "2026-12-31")).toBe(0);
  expect(() => addWorkingDays("2026-12-31", 1, { weekdays: [] })).toThrow("Monday is 1");
  expect(["2024-12-30", "2026-01-01", "2026-12-31", "2028-01-02"].map(weekNumber)).toEqual([
    1, 1, 53, 52,
  ]);
});

test("a repeat knows its exceptions and says when it can't be", () => {
  const weekly = { every: "week", count: 4 } as const;
  expect(recurringDates("2027-01-04", weekly, { except: ["2027-01-11"] })).toEqual([
    "2027-01-04",
    "2027-01-18",
    "2027-01-25",
  ]);
  expect(recurringDates("2027-01-04", weekly, { from: "2027-01-20" })).toEqual(["2027-01-25"]);
  expect(recurringDates("2027-01-31", { every: "month", count: 3 })).toEqual([
    "2027-01-31",
    "2027-03-31",
    "2027-05-31",
  ]);
  // There is no such day, ever: it ends all the same.
  expect(
    recurringDates("2027-02-01", { every: "month", interval: 12, monthDay: 31, count: 1 }),
  ).toEqual([]);
  expect(() => recurringDates("2027-01-04", { every: "week" })).toThrow("never ends");
  expect(() =>
    recurringDates("2027-01-04", { every: "week", nth: 2 }, { to: "2028-01-01" }),
  ).toThrow('every: "month"');
});

test("what calendar apps write is read, and nothing of it wrongly", () => {
  const until = "RRULE:FREQ=WEEKLY;WKST=MO;UNTIL=20270630T215900Z;BYDAY=TU";
  expect(parseRRule(until, "Europe/Paris")).toEqual({
    every: "week",
    until: "2027-06-30",
    weekdays: [2],
  });
  expect(formatRRule({ every: "week", until: "2027-06-30" }, "Europe/Paris")).toBe(
    "FREQ=WEEKLY;UNTIL=20270630T215900Z",
  );
  for (const text of [
    "FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1",
    "FREQ=MONTHLY;BYDAY=1MO,3WE",
    "FREQ=HOURLY",
    "COUNT=3",
  ])
    expect(() => parseRRule(text)).toThrow("can't be read because of");
});

const say = (repeat: Repeat) => formatRepeat("2027-01-31", repeat);

test("a repeat in words, also in those of the project", () => {
  expect(say({ every: "week", count: 1 })).toBe("every week on Sunday, 1 time");
  expect(say({ every: "day", weekdays: [1, 2, 3, 4, 5, 6, 7] })).toBe("every day");
  expect(say({ every: "day", weekdays: [6, 7] })).toBe("every week on Saturday and Sunday");
  expect(say({ every: "month" })).toBe("every month on day 31");
  expect(say({ every: "month", monthDay: -1, interval: 3 })).toBe("every 3 months on the last day");
  expect(say({ every: "year" })).toBe("every year on January 31");
  const german = { other: "alle {0} Wochen am {1}" };
  setReader(() => ({
    language: "de",
    words: (text) => (text === "every {0} weeks on {1}" ? german : undefined),
  }));
  expect(say({ every: "week", interval: 2 })).toBe("alle 2 Wochen am Sonntag");
  // Nobody translated this one: it stays whole in the language it was written in.
  expect(say({ every: "month", weekdays: [7], nth: -1 })).toBe("every month on the last Sunday");
  setReader(() => ({ language: "en", zone: "UTC" }));
});

test("tax and net always make the gross, and currencies know their cents", () => {
  for (let cents = 1; cents < 3000; cents += 7)
    for (const rate of [5.5, 7, 19, 20, 21]) {
      const { net, tax, gross } = removeTax(cents / 100, rate);
      expect(toCents(net) + toCents(tax)).toBe(toCents(gross));
    }
  expect(addTax(1000, 8, "JPY")).toEqual({ net: 1000, tax: 80, gross: 1080 });
  expect(toCents(1.5, "KWD")).toBe(1500);
  expect(() => toCents(1, "euro")).toThrow('"EUR"');
  expect(() => convertMoney(1, "EUR", "USD", { EUR: 1 })).toThrow("no rate for USD");
});

test("units of one kind turn into each other, others don't", () => {
  expect(convertUnit(-40, "celsius", "fahrenheit")).toBe(-40);
  expect(convertUnit(1, "pound", "gram")).toBe(453.59237);
  // @ts-expect-error A kilogram is no length.
  expect(() => convertUnit(1, "kilogram", "meter")).toThrow("no way from kilogram to meter");
});
