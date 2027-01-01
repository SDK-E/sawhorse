import { unzipSync, zipSync } from "fflate";
import { expect, test } from "vitest";
import { readSpreadsheet, toCsv, toExcel } from "../src/index.ts";

const bytes = (text: string) => new TextEncoder().encode(text);

test("a text that begins like a formula stays a text, in Excel and in CSV", async () => {
  const rows = [{ name: "=1+1" }, { name: "+33 1" }, { name: "-5" }, { name: "@home" }];
  const csv = toCsv(rows);
  expect(csv).toBe('\uFEFFname\r\n"\'=1+1"\r\n"\'+33 1"\r\n"\'-5"\r\n"\'@home"\r\n');
  const file = await toExcel(rows);
  // A formula in a file of Excel is an <f>. There must be none.
  const sheet = new TextDecoder().decode(unzipSync(file)["xl/worksheets/sheet1.xml"]);
  expect(sheet).not.toContain("<f>");
  const texts = [["name"], ["=1+1"], ["+33 1"], ["-5"], ["@home"]];
  expect(await readSpreadsheet(file)).toEqual(texts);
  expect(await readSpreadsheet(bytes(csv))).toEqual(texts);
});

test("numbers below zero stay numbers in CSV", () => {
  expect(toCsv([{ price: -5.5 }])).toBe("\uFEFFprice\r\n-5.5\r\n");
});

test("numbers, days and yes come back from Excel as what they were", async () => {
  const day = new Date("2026-12-31T00:00:00Z");
  const file = await toExcel([{ n: 1.5, day, yes: true, nothing: null, broken: "a\u0001b" }]);
  expect((await readSpreadsheet(file))[1]).toEqual([1.5, day, true, null, "ab"]);
});

test("CSV is read with any of the usual signs between columns, and in the old alphabet too", async () => {
  expect(await readSpreadsheet(bytes("name;price\nZoé;1,5\n"))).toEqual([
    ["name", "price"],
    ["Zoé", "1,5"],
  ]);
  expect((await readSpreadsheet(bytes('sep=;\na;"b;\nc"')))[0]).toEqual(["a", "b;\nc"]);
  expect((await readSpreadsheet(Uint8Array.from([0x5a, 0x6f, 0xe9, 0x09, 0x31])))[0]).toEqual([
    "Zoé",
    "1",
  ]);
});

test("what is no spreadsheet is refused in words", async () => {
  const old = Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0]);
  await expect(readSpreadsheet(old)).rejects.toThrow("Save it as .xlsx");
  await expect(
    readSpreadsheet(zipSync({ "a.txt": bytes("a") }) as Uint8Array<ArrayBuffer>),
  ).rejects.toThrow("no Excel file");
  const picture = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0]);
  await expect(readSpreadsheet(picture)).rejects.toThrow("no spreadsheet");
});

test("a small file that unpacks to fill all memory is refused before it is unpacked", async () => {
  const bomb = zipSync({ "xl/workbook.xml": new Uint8Array(201_000_000) }, { level: 1 });
  await expect(readSpreadsheet(bomb as Uint8Array<ArrayBuffer>)).rejects.toThrow("too big");
});
