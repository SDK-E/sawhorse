import { expect, test } from "vitest";
import { z } from "zod";
import * as to from "../src/index.ts";

test("says the same about a mail address as a field that asks for one", () => {
  const all = [
    "ana@example.com",
    "a.b+c@mail.example.co",
    "o'neil@example.ie",
    "a_b-c@ex-ample.com",
  ];
  const none = [
    "ana@example",
    "ana example.com",
    ".ana@example.com",
    "a..b@example.com",
    "ana@-x.com",
    "",
  ];
  for (const one of [...all, ...none])
    expect([one, to.isEmail(one)]).toEqual([one, z.email().safeParse(one).success]);
  expect(all.every(to.isEmail)).toBe(true);
  expect(none.some(to.isEmail)).toBe(false);
});

test.each([
  [" example.com/ ", "https://example.com"],
  ["HTTP://Example.com/A?b=1#c", "http://example.com/A?b=1#c"],
  ["localhost:3000/x", "https://localhost:3000/x"],
  ["bücher.example", "https://xn--bcher-kva.example"],
  ["javascript:alert(1)", undefined],
  ["mailto:ana@example.com", undefined],
  ["https://bank.example@evil.example", undefined],
  ["just words", undefined],
  ["word", undefined],
  ["", undefined],
])("the web address %s", (typed, kept) => {
  expect(to.normalizeUrl(typed)).toBe(kept);
});

test("phone numbers of many countries, and a country that is none", () => {
  expect(to.normalizePhone("(415) 555-2671", "US")).toBe("+14155552671");
  expect(to.normalizePhone("+44 20 7946 0958")).toBe("+442079460958");
  expect(to.normalizePhone("020 7946 0958")).toBeUndefined();
  expect(to.isPhone("call me", "FR")).toBe(false);
  expect(to.formatPhone("+4930123456", "FR")).toBe("+49 30 123456");
  expect(to.formatPhone("ask Ana")).toBe("ask Ana");
  expect(() => to.isPhone("06", "France")).toThrow('"France" is no country.');
});

test("accounts, banks and VAT numbers by their check digits", () => {
  expect(to.isIban("DE89 3704 0044 0532 0130 01")).toBe(false);
  expect(to.isIban("")).toBe(false);
  expect(to.formatIban("")).toBe("");
  expect(to.isBic("deutdeff500")).toBe(true);
  expect(to.isBic("DEUT")).toBe(false);
  for (const one of ["GB980780684", "DE136695976", "EL 094259216", "CHE-107.787.577 IVA"])
    expect([one, to.isVatNumber(one)]).toEqual([one, true]);
  for (const one of ["DE136695977", "US12", "", "136695976"])
    expect(to.isVatNumber(one)).toBe(false);
});
