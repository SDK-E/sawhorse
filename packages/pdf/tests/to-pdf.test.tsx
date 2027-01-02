import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { expect, test, vi } from "vitest";
import { toPdf } from "../src/index.ts";
import { PIXEL, stand, textOf } from "./house.ts";

const boxOf = async (look: object) =>
  /\/MediaBox\s*\[([^\]]+)\]/
    .exec(Buffer.from(await toPdf(<p>x</p>, { title: "x", ...look })).toString("latin1"))![1]!
    .trim()
    .split(/\s+/)
    .map((one) => Math.round(Number(one)));
const withPicture = (src: string) => toPdf(<img src={src} alt="" />, { title: "x" });

const fileOf = (name: string) => readFileSync(createRequire(import.meta.url).resolve(name));

const LINES = Array.from({ length: 90 }, (_, n) => `Row number ${n + 1}`);
const Table = () => (
  <table>
    <thead>
      <tr>
        <th>What</th>
        <th className="number">Price</th>
      </tr>
    </thead>
    <tbody>
      {LINES.map((one) => (
        <tr key={one}>
          <td>{one}</td>
          <td className="number">1.00</td>
        </tr>
      ))}
    </tbody>
  </table>
);

test("a long table goes over pages, each with the names of its columns and its number, and no row is lost", async () => {
  const pages = await textOf(await toPdf(<Table />, { title: "Prices" }));
  expect(pages.length).toBeGreaterThan(2);
  for (const page of pages) expect(page).toContain("What");
  for (const one of LINES)
    expect(pages.filter((page) => `${page}\n`.match(`${one}\\D`))).toHaveLength(1);
  expect(pages[0]).not.toContain("Prices");
  expect(pages[1]).toMatch(new RegExp(`Prices\\s*2 / ${pages.length}`));
});

test("its own header and footer stand on every page, and false takes the footer away", async () => {
  const own = { title: "Prices", header: <b>Ada & Co</b>, footer: "Thank you" };
  for (const page of await textOf(await toPdf(<Table />, own))) {
    expect(page).toContain("Ada & Co");
    expect(page).toContain("Thank you");
  }
  const [, second] = await textOf(await toPdf(<Table />, { title: "Prices", footer: false }));
  expect(second).not.toContain("Prices");
});

test("letters of Europe are drawn, and one that no font has is a gap and a line in the log", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const europe = "Łódź Ελλάδα Київ Việt Ærø ẞ €";
  expect((await textOf(await toPdf(<p>{europe}</p>, { title: "Towns" })))[0]).toContain(europe);
  expect(warn).not.toHaveBeenCalled();
  for (const archive of [false, true]) {
    const [page] = await textOf(await toPdf(<p>Tokyo 東京</p>, { title: "Towns", archive }));
    expect(page).toContain("Tokyo");
  }
  expect(warn).toHaveBeenCalledTimes(1);
  expect(warn.mock.calls[0]![0]).toContain("東");
  warn.mockRestore();
});

test("while a long paper is drawn the program goes on, and two at once both come", async () => {
  let turns = 0;
  const clock = setInterval(() => turns++, 5);
  const long = toPdf(
    Array.from({ length: 12 }, (_, n) => <Table key={n} />),
    { title: "Long" },
  );
  const [pages, [short]] = await Promise.all([
    long.then(textOf),
    toPdf(<p>Short</p>, { title: "Short" }).then(textOf),
  ]);
  clearInterval(clock);
  expect(pages.length).toBeGreaterThan(20);
  expect(short).toContain("Short");
  expect(turns).toBeGreaterThan(10);
});

test("size, direction and margin are as asked", async () => {
  expect(await boxOf({})).toEqual([0, 0, 595, 842]);
  expect(await boxOf({ landscape: true })).toEqual([0, 0, 842, 595]);
  // A badge of 86 by 54 millimetres.
  expect(await boxOf({ size: { width: 86, height: 54 }, margin: 4 })).toEqual([0, 0, 244, 153]);
});

test("for an archive it says so, and another file can lie inside", async () => {
  const attach = [{ name: "lines.xml", content: "<lines/>", type: "text/xml", says: "The lines" }];
  const file = Buffer.from(await toPdf(<p>x</p>, { title: "x", archive: true, attach })).toString(
    "latin1",
  );
  expect(file).toMatch(/pdfaid:part>3|pdfaid:part="3"/);
  expect(file).toContain("lines.xml");
});

test("pictures come from the folder public, never from above it and never from elsewhere", async () => {
  stand({ "logo.png": PIXEL });
  expect(Buffer.from(await withPicture("/logo.png")).toString("latin1")).toContain("/Image");
  await expect(withPicture("/gone.png")).rejects.toThrow(
    "There is no /gone.png in the folder public.",
  );
  for (const src of ["/../secret.txt", "/%2e%2e/secret.txt", "/..%2fsecret.txt"])
    await expect(withPicture(src)).rejects.toThrow("There is no");
  for (const src of [
    "https://elsewhere.example/a.png",
    "//elsewhere.example/a.png",
    "file:///etc/passwd",
    "secret.txt",
  ])
    await expect(withPicture(src)).rejects.toThrow("only pictures of its own project");
});

test("letters of the project come first, and bring what Inter doesn't have", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  stand({
    "brand.woff2": fileOf("@fontsource/pacifico/files/pacifico-latin-400-normal.woff2"),
    "arabic.woff2": fileOf(
      "@fontsource-variable/noto-sans-arabic/files/noto-sans-arabic-arabic-wght-normal.woff2",
    ),
  });
  const words = (
    <p>
      Hello <b>Ada</b> مرحبا Ελλάδα
    </p>
  );
  const file = await toPdf(words, {
    title: "x",
    fonts: { Brand: "/brand.woff2", Arabic: ["/arabic.woff2"] },
  });
  const used = Buffer.from(file).toString("latin1");
  for (const name of ["Pacifico", "NotoSansArabic", "Inter"])
    expect(used).toMatch(new RegExp(`FontName\\s*/\\w*\\+?${name}`));
  expect(warn).not.toHaveBeenCalled();
  warn.mockRestore();
});
