import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, expect, test } from "vitest";
import * as to from "../src/index.ts";

const begin = { language: "en", zone: "UTC" };
afterEach(() => to.setReader(() => begin));

test("a day on a date is a date, and on a time it is 24 hours, also when the clocks change", () => {
  const paris = "Europe/Paris";
  // In the night to 29 March 2026 the clocks there go from 2 to 3.
  expect(to.addDays("2026-03-28", 1)).toBe("2026-03-29");
  const noon = to.zonedTime("2026-03-28", "12:00", paris);
  expect(to.localTime(to.addDays(noon, 1), paris)).toBe("13:00");
  const same = to.zonedTime(to.addDays(to.localDate(noon, paris), 1), "12:00", paris);
  expect([to.localTime(same, paris), to.minutesBetween(noon, same) / 60]).toEqual(["12:00", 23]);
  // An hour that isn't there becomes the one after it, and of one that is there twice the first counts.
  expect(to.localTime(to.zonedTime("2026-03-29", "02:30", paris), paris)).toMatch(/^0[13]:30$/);
  expect(to.localTime(to.zonedTime("2026-10-25", "02:30", paris), paris)).toBe("02:30");
});

const hoursOf = (days: string | to.Range) => {
  const { from, to: end } = to.wholeDays(days, "Europe/Paris");
  return to.minutesBetween(from, end) / 60;
};
test("a day lasts as long as the clocks there say, and several go to the end of the last one", () => {
  expect(hoursOf("2026-03-29")).toBe(23);
  expect(hoursOf("2026-10-25")).toBe(25);
  expect(hoursOf({ from: "2026-07-06", to: "2026-07-12" })).toBe(168);
  const time = "2026-07-06T09:00:00.000Z";
  expect(to.wholeDays({ from: time, to: time })).toEqual({ from: time, to: time });
});

test("what is no date says so, and how to write one", () => {
  for (const wrong of ["31.12.2026", "2026-02-31", "", "tomorrow"])
    expect(() => to.addDays(wrong, 1)).toThrow('A date is "2026-12-31"');
  expect(() => to.addHours("2026-12-31", 1)).toThrow("zonedTime(");
  expect(() => to.zonedTime("2026-12-31", "9 am")).toThrow('Write "09:30"');
});

test("the helpers speak the language of whoever reads, with the words of the project", () => {
  const polish = {
    one: "{0} miejsce",
    few: "{0} miejsca",
    many: "{0} miejsc",
    other: "{0} miejsca",
  };
  const words = (said: string) => (said === "{0} seats" ? polish : undefined);
  to.setReader(() => ({ language: "pl", zone: "Europe/Warsaw", words }));
  const seats = [1, 2, 5, 22].map((many) => to.pluralize(many, "{0} seat", "{0} seats"));
  expect(seats).toEqual(["1 miejsce", "2 miejsca", "5 miejsc", "22 miejsca"]);
  // What nobody translated stays as it was written, with the rules of that language.
  expect(to.pluralize(2, "{0} bike", "{0} bikes")).toBe("2 bikes");
  expect(to.formatTime("2026-07-01T07:30:00Z")).toBe("09:30");
  to.setReader(() => ({ language: "fr", written: "fr" }));
  expect(to.pluralize(0, "{0} place", "{0} places")).toBe("0 place");
  to.setReader(() => ({ language: "sv" }));
  expect(
    to
      .sortBy(
        ["ö", "z", "a"].map((name) => ({ name })),
        "name",
      )
      .map(({ name }) => name),
  ).toEqual(["a", "z", "ö"]);
});

test("while a page is drawn, now is the moment it was asked for", () => {
  const drawn = "2026-12-31T23:30:00.000Z";
  to.setReader(() => ({ language: "en", zone: "UTC", drawn }));
  expect([to.today(), to.timeAgo("2026-12-31T23:00:00Z"), to.timeAgo("2027-01-01")]).toEqual([
    "2026-12-31",
    "30 minutes ago",
    "tomorrow",
  ]);
  to.setReader(() => ({ language: "en", zone: "Europe/Paris", drawn }));
  expect([to.today(), to.timeAgo("2027-01-01")]).toEqual(["2027-01-01", "today"]);
});

test("whoever knows nothing of the reader leaves it to the one before", () => {
  let language: string | undefined = "de";
  to.setReader(() => ({ language: "fr" }));
  to.setReader(() => (language ? { language } : undefined));
  expect(to.formatNumber(1.5)).toBe("1,5");
  language = undefined;
  expect(to.formatList(["thé", "lait"])).toBe("thé et lait");
  to.setReader(() => ({ language: "es", isUsual: true }));
  expect(to.formatList(["thé", "lait"])).toBe("thé et lait");
});

test("addresses and capitals in German, Turkish and Arabic", () => {
  expect(to.slugify("Über uns: Größe & Maß", "de")).toBe("ueber-uns-groesse-and-mass");
  expect(to.slugify("Işık Çiçeği", "tr")).toBe("isik-cicegi");
  expect(to.slugify("مرحبا بالعالم", "ar")).toMatch(/^[a-z]+-[a-z]+$/);
  expect(to.capitalize("ısı", "tr")).toBe("Isı");
  expect(to.capitalize("مرحبا", "ar")).toBe("مرحبا");
});

test("what is missing comes last, whichever way", () => {
  const all = [{ at: null }, { at: "b" }, { at: undefined }, { at: "a" }];
  expect(to.sortBy(all, "at").map(({ at }) => at)).toEqual(["a", "b", null, undefined]);
  expect(to.sortBy(all, "-at").map(({ at }) => at)).toEqual(["b", "a", null, undefined]);
});

test("an amount is split without losing a cent", () => {
  for (const [amount, by] of [
    [100, 3],
    [0.05, 2],
    [-10, 3],
    [19.99, [5, 3, 1]],
    [1, 7],
  ] as const)
    expect(to.sum(to.splitAmount(amount, by))).toBe(amount);
});

test("work is tried again, done so many at once, and remembered", async () => {
  let times = 0;
  const shaky = async () => {
    if (++times < 3) throw new Error("not yet");
    return times;
  };
  expect(await to.retry(shaky, { wait: 1 })).toBe(3);
  await expect(to.retry(() => Promise.reject(new Error("never")), { wait: 1 })).rejects.toThrow(
    "never",
  );
  let [now, most] = [0, 0];
  await to.mapLimit(to.range(20), 4, async () => {
    most = Math.max(most, ++now);
    await to.sleep(2);
    now--;
  });
  expect(most).toBe(4);
  let asked = 0;
  const known = to.memoize(async (name: string) => {
    if (name === "bad") throw new Error("bad");
    return ++asked;
  });
  expect([await known("a"), await known("a"), await known("b")]).toEqual([1, 1, 2]);
  await expect(known("bad")).rejects.toThrow("bad");
  await expect(known("bad")).rejects.toThrow("bad");
});

test("another service is asked, and what it refuses is said", async () => {
  const service = createServer((request, response) => {
    if (request.url === "/slow") return;
    response.statusCode = request.url?.startsWith("/gone") ? 404 : 200;
    request.setEncoding("utf8").on("data", (text) => response.end(JSON.stringify({ text })));
    if (request.method === "GET") response.end(JSON.stringify({ name: "Ada" }));
  });
  await new Promise<void>((done) => void service.listen(0, done));
  const at = `http://localhost:${(service.address() as AddressInfo).port}`;
  expect(await to.fetchJson(`${at}/ada`)).toEqual({ name: "Ada" });
  expect(await to.fetchJson(at, { json: { a: 1 } })).toEqual({ text: '{"a":1}' });
  await expect(to.fetchJson(`${at}/gone?key=secret`)).rejects.toThrow(
    /\/gone answered 404: \{"name"/,
  );
  await expect(to.fetchJson(`${at}/slow`, { timeout: 50 })).rejects.toThrow("timeout");
  service.closeAllConnections();
  service.close();
});

test("a span of days is written with the same letters on the server as in the browser", () => {
  for (const language of ["en", "en-GB", "fr", "de"])
    expect(to.formatDateRange("2026-12-28", "2027-01-03", "long", { language })).not.toMatch(
      /[\u2009\u202f]/,
    );
});
