import { expect, test } from "vitest";
import { periodsFrom, wordedOf, writerOf } from "../src/period.ts";

test("goes from one period to the next, over the end of a year", () => {
  expect(periodsFrom("2026-11", "2027-02")).toEqual(["2026-11", "2026-12", "2027-01", "2027-02"]);
  expect(periodsFrom("2026-02-27", "2026-03-01")).toEqual([
    "2026-02-27",
    "2026-02-28",
    "2026-03-01",
  ]);
  expect(periodsFrom("2026-Q4", "2027-Q1")).toEqual(["2026-Q4", "2027-Q1"]);
  expect(periodsFrom("2024", "2026")).toEqual(["2024", "2025", "2026"]);
  // 2026 has 53 weeks.
  expect(periodsFrom("2026-W52", "2027-W01")).toEqual(["2026-W52", "2026-W53", "2027-W01"]);
  // A year of four numbers always, and never without end.
  expect(periodsFrom("1900-01-01", "2026-01-01")).toBeUndefined();
});

test("writes a period short under the chart, and whole beside a number", () => {
  const { short, whole } = writerOf("en");
  // The year stands where it begins.
  expect(short("2027-01", "2026-12")).toEqual(["Jan", "2027"]);
  expect(short("2027-02", "2027-01")).toEqual(["Feb"]);
  expect(short("2027-02")).toEqual(["Feb", "2027"]);
  expect(whole("2027-01")).toBe("January 2027");
  expect(short("2027-02-03", "2027-02-02")).toEqual(["Feb 3"]);
  expect(whole("2027-02-03")).toBe("February 3, 2027");
  expect(whole("2026-W05")).toBe("Jan 26 – Feb 1, 2026");
  expect(whole("2026-Q1")).toBe("Jan – Mar 2026");
  expect(short("2026-Q2", "2026-Q1")).toEqual(["Apr – Jun"]);
  expect(whole("2026")).toBe("2026");
  expect(short("2026", "2025")).toEqual(["2026"]);
  expect(writerOf("fr").whole("2027-01")).toBe("janvier 2027");
});

test("hours and minutes: round ones have words, and the day where it begins", () => {
  const keys = periodsFrom("2027-01-31T22", "2027-02-01T21")!;
  expect(keys).toHaveLength(24);
  expect(keys[2]).toBe("2027-02-01T00");
  // Every third one, and of these the round ones: midnight, not 22:00.
  const shown = wordedOf(keys, 9).map((at) => keys[at]!.slice(11));
  expect(shown).toEqual(["00", "03", "06", "09", "12", "15", "18", "21"]);
  expect(periodsFrom("2027-01-31T23:58", "2027-02-01T00:01")).toEqual([
    "2027-01-31T23:58",
    "2027-01-31T23:59",
    "2027-02-01T00:00",
    "2027-02-01T00:01",
  ]);
  const { short, whole } = writerOf("en-GB");
  expect(short("2027-02-01T03", "2027-02-01T00")).toEqual(["03:00"]);
  expect(short("2027-02-01T00", "2027-01-31T21")).toEqual(["00:00", "1 Feb"]);
  expect(writerOf("en-US").short("2027-02-01T15", "2027-02-01T12")).toEqual(["3 PM"]);
  expect(whole("2027-02-01T14:05")).toContain("1 February 2027");
  expect(whole("2027-02-01T14:05")).toContain("14:05");
});
