import { expect, test } from "vitest";
import { linksOf } from "../src/links.ts";

test("each calendar app gets the address in the form it takes", () => {
  const url = "https://club.example/api/calendar-feeds/a-key/shifts.ics";
  const links = new Map(linksOf(url, "My shifts & more").map(([label, href]) => [label, href]));
  const own = "webcal://club.example/api/calendar-feeds/a-key/shifts.ics";
  expect(links.get("On this device")).toBe(own);
  expect(new URL(links.get("Google Calendar")!).searchParams.get("cid")).toBe(own);
  for (const name of ["Outlook.com", "Outlook at work or school"]) {
    const { searchParams } = new URL(links.get(name)!);
    expect(Object.fromEntries(searchParams)).toEqual({ url, name: "My shifts & more" });
  }
});
