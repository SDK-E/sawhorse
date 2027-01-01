import { expect, test } from "vitest";
import { periodsFrom, writerOf } from "../src/period.ts";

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
