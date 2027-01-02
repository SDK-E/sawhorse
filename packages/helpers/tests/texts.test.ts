import { expect, test } from "vitest";
import {
  colorFor,
  colorScale,
  contrastRatio,
  highlight,
  isReadable,
  linkify,
  lighten,
  safeFileName,
  searchList,
  similarity,
  stripHtml,
  unzipFiles,
  zipFiles,
} from "../src/index.ts";

test("only the words of a page are left, whatever its author forgot to close", () => {
  expect(stripHtml("a<script>alert(1)</script >b<style>p{}")).toBe("a b");
  expect(stripHtml('<a title="1 > 0" href="/x">Read</a> on<!-- not this')).toContain("on");
  expect(stripHtml("3 < 4 &#8364; &#x20AC; &nope; <img src=x")).toBe("3 < 4 € € &nope;");
});

const hrefs = (text: string) => linkify(text).flatMap(({ href = [] }) => href);
test("links end where the sentence goes on, and only lead to the web or to a mailbox", () => {
  expect(hrefs("(see https://a.example/b_(c)) or www.b.example, or mail ann@c.example.")).toEqual([
    "https://a.example/b_(c)),".slice(0, -1),
    "https://www.b.example",
    "mailto:ann@c.example",
  ]);
  expect(hrefs("javascript:alert(1) data:text/html,x file:///etc")).toEqual([]);
  const text = "No address in here, only words.";
  expect(linkify(text)).toEqual([{ text }]);
});

test("texts of a million letters take no longer than they should", () => {
  const long = "a".repeat(1_000_000);
  const begun = performance.now();
  for (const text of [
    long,
    ".".repeat(1_000_000),
    `${"<script".repeat(140_000)}`,
    "www.".repeat(250_000),
  ]) {
    linkify(text);
    stripHtml(text);
  }
  safeFileName(".".repeat(1_000_000));
  expect(performance.now() - begun).toBeLessThan(2500);
});

test("what was searched for is marked, also where a letter is made of two signs", () => {
  const two = "Cafe\u0301 Rene\u0301";
  expect(highlight(two, "RENÉ").find(({ isMatch }) => isMatch)?.text).toBe("Rene\u0301");
  expect(highlight("banana", "ana").map(({ text }) => text)).toEqual(["b", "anana"]);
  expect(highlight("tea", "")).toEqual([{ text: "tea", isMatch: false }]);
});

test("a list on the page is searched by several fields, and an empty search shows all", () => {
  const people = [
    { name: "Zoé Martin", town: "Lyon" },
    { name: "Ada King", town: "London" },
  ];
  expect(searchList(people, "lyon zoe", ["name", "town"])).toEqual([people[0]]);
  expect(searchList(people, " ", ["name"])).toEqual(people);
  expect(similarity("", "")).toBe(1);
});

test("every color made from a name carries white letters, and a scale goes from light to dark", () => {
  const all = Array.from({ length: 500 }, (_, at) => colorFor(`Person ${at}`));
  expect(all.every((one) => isReadable("white", one))).toBe(true);
  expect(new Set(all).size).toBeGreaterThan(150);
  const shades = Object.values(colorScale("#2357d8")).map((one) => contrastRatio(one, "black"));
  expect(shades).toEqual(shades.toSorted((a, b) => b - a));
  expect(lighten("white")).toBe("#ffffff");
  expect(() => lighten("blu")).toThrow('"blu" is no color');
});

test("a file name is safe on every computer", () => {
  expect(safeFileName("../../etc/passwd")).toBe("-..-etc-passwd");
  expect(safeFileName("invoice\u202Efdp.exe")).toBe("invoicefdp.exe");
  expect(safeFileName("con.txt")).toBe("_con.txt");
  expect(safeFileName(" ... ")).toBe("file");
  expect(safeFileName(`${"a".repeat(300)}.pdf`)).toHaveLength(200);
});

test("a ZIP gives back what went in, and one that would grow too large stays shut", async () => {
  const zip = await zipFiles({ "a/é.txt": "tea", "b.bin": new Uint8Array([0, 255]) });
  const files = unzipFiles(zip);
  expect(new TextDecoder().decode(files["a/é.txt"])).toBe("tea");
  expect([...files["b.bin"]!]).toEqual([0, 255]);
  const large = await zipFiles({ "zeros.bin": new Uint8Array(2_000_000) });
  expect(() => unzipFiles(large, { most: 1_000_000 })).toThrow("more than");
  const bad = await zipFiles({ "../out.txt": "x" });
  expect(() => unzipFiles(bad)).toThrow("leads out of its folder");
});
