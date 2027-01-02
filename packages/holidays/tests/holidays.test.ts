import { expect, test } from "vitest";
import { holidayPlaces, holidays } from "../src/index.ts";

const datesOf = (...asked: Parameters<typeof holidays>) =>
  holidays(...asked).map(({ date }) => date);

test("those of a country, with the names people there know", () => {
  const french = "01-01 03-29 05-01 05-06 05-08 05-17 07-14 08-15 11-01 11-11 12-25";
  expect(datesOf("FR", 2027)).toEqual(french.split(" ").map((day) => `2027-${day}`));
  expect(holidays("FR", 2027)[1]?.name).toBe("Lundi de Pâques");
  expect(holidays("FR", 2027, { language: "de" })[1]?.name).toBe("Ostermontag");
});

test("a part of a country has its own, and two dates may lie in two years", () => {
  const winter = ["2026-12-25", "2026-12-26", "2027-01-01", "2027-01-06"];
  expect(datesOf("DE-BY", { from: "2026-12-20", to: "2027-01-31" })).toEqual(winter);
  expect(datesOf("DE", { from: "2027-01-02", to: "2027-01-31" })).toEqual([]);
  // Christmas on a weekend: people get the days after it as well.
  const december = ["2027-12-25", "2027-12-26", "2027-12-27", "2027-12-28"];
  expect(datesOf("GB-ENG", { from: "2027-12-01", to: "2027-12-31" })).toEqual(december);
});

test("several days are one each, and half ones only for whoever asks", () => {
  expect(datesOf("SA", { from: "2027-03-01", to: "2027-03-31" }).length).toBeGreaterThan(2);
  const december = { from: "2027-12-20", to: "2027-12-31" };
  expect(holidays("IS", december).some(({ from }) => from)).toBe(false);
  expect(holidays("IS", december, { halfDays: true })[0]).toMatchObject({
    date: "2027-12-24",
    from: "13:00",
  });
});

test("whoever writes a place wrongly learns which there are", () => {
  expect(holidayPlaces().length).toBeGreaterThan(150);
  expect(holidayPlaces("DE")).toContainEqual({ code: "DE-BY", name: "Bayern" });
  expect(holidayPlaces("DE-BY").map(({ code }) => code)).toContain("DE-BY-A");
  expect(() => holidays("France", 2027)).toThrow('Write a country: "FR"');
  expect(() => holidays("DE-ZZ", 2027)).toThrow("Known: DE-BB, DE-BE");
  expect(() => holidays("DE", { from: "1.1.2027", to: "2027-12-31" })).toThrow("needs a year");
});

test("every place there is can be read", () => {
  for (const { code } of holidayPlaces())
    for (const { date, name } of holidays(code, 2027)) {
      expect(date).toMatch(/^2027-\d\d-\d\d$/);
      expect(name).not.toBe("");
    }
});
