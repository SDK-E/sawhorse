import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { field, model, storage, z, type Model } from "sawhorse";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { documents, find, finder } from "../src/index.ts";
import { build } from "./house.ts";

/** A PDF with one page that says this. */
function pdfOf(words: string): Uint8Array<ArrayBuffer> {
  const draw = `BT /F1 12 Tf 72 700 Td (${words}) Tj ET`;
  const parts = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let all = "%PDF-1.4\n";
  const places = parts.map((part, at) => {
    const place = all.length;
    all += `${at + 1} 0 obj\n${part}\nendobj\n`;
    return `${String(place).padStart(10, "0")} 00000 n \n`;
  });
  const end = all.length;
  all += `xref\n0 6\n0000000000 65535 f \n${places.join("")}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${end}\n%%EOF`;
  return new Uint8Array(Buffer.from(all));
}

const folder = mkdtempSync("/tmp/handbook-");
mkdirSync(join(folder, "care"));
writeFileSync(
  join(folder, "care/tools.md"),
  `---\nby: me\n---\n# Tools\nWelcome.\n\n## Lending\nA saw is lent for a week.\n\n~~~sh\n# no heading\n~~~\n\n## Fees & fines\nLate costs two coins.\n\n${"Nothing here. ".repeat(300)}`,
);
writeFileSync(join(folder, "rules.pdf"), pdfOf("Children need a grown-up."));
const handbook = documents({ name: "handbook", folder });
const contract = model({
  name: "contract",
  fields: {
    title: field.text(),
    paper: field.file().optional(),
    more: field.list(z.object({ about: field.text(), paper: field.file() })).default([]),
  },
});
const papers = documents({ name: "contract-paper", of: contract });
const notice = model({ name: "notice", read: "everybody", fields: { sheet: field.file() } });
const sheets = documents({ name: "notice-sheet", of: notice });
const models = [contract, handbook, papers, notice, sheets] as unknown as Model[];
let house: Awaited<ReturnType<typeof build>>;
beforeAll(async () => {
  house = await build(models, {
    pages: { handbook: "/handbook/:file#:part", "contract-paper": "/contracts/:file" },
  });
  await vi.waitFor(
    async () => expect(await house.as("ana", () => find("lent"))).not.toEqual([]),
    8000,
  );
});
afterAll(async () => {
  await house.machine.close();
  rmSync(folder, { recursive: true });
});
const read = () => house.as(null, () => house.run("search-documents"));

test("a folder is found in pieces, each with its place, and nobody writes into it", async () => {
  const [lent] = await house.as("ana", () => find("saw lent"));
  expect(lent).toMatchObject({
    title: "Tools › Lending",
    text: expect.stringContaining("# no heading"),
    address: "/handbook/care/tools.md#lending",
  });
  const [late] = await house.as("ana", () => find("coins"));
  expect(late).toMatchObject({ address: "/handbook/care/tools.md#fees-fines" });
  const [rule] = await house.as("ana", () => find("grown-up"));
  expect(rule).toMatchObject({ title: "rules", address: "/handbook/rules.pdf#page=1" });
  const forged = { title: "x", text: "saw", file: "x", part: "", mark: "x" };
  await expect(house.as("ana", () => handbook.create(forged))).rejects.toThrow();
  expect(finder({ name: "look", in: [handbook] }).untrusted).toBe(false);
});

test("an uploaded file is found by who may read its record, and is gone with it", async () => {
  const add = (title: string, words: string) =>
    house.as("ana", async () => {
      const { id } = await storage.put(`${title}.pdf`, new Blob([pdfOf(words)]));
      return contract.create({ title, paper: id });
    });
  const one = await add("roof", "The roof is done in May.");
  const two = await add("cellar", "The cellar is done in June.");
  await house.as("ana", async () => {
    const { id } = await storage.put("Closing.txt", new Blob(["Closed on Friday."]));
    await notice.create({ sheet: id });
    const other = await storage.put(
      "photo.png",
      new Blob([new Uint8Array([137, 80, 78, 71, 0, 255])]),
    );
    await notice.create({ sheet: other.id });
  });
  await read();
  await read();
  const seen = (who: string, words: string) => house.as(who, () => find(words, { in: [papers] }));
  expect(await seen("ana", "may roof")).toMatchObject([
    { title: "roof", address: `/contracts/${one.id}`, text: "The roof is done in May." },
  ]);
  expect(await seen("ben", "roof")).toEqual([]);
  const open = (words: string) => house.as("ben", () => find(words, { in: [sheets] }));
  expect(await open("friday")).toMatchObject([{ title: "Closing", text: "Closed on Friday." }]);
  expect(await open("photo")).toMatchObject([{ title: "photo.png", text: "" }]);
  expect(finder({ in: [papers] }).untrusted).toBe(true);
  // At once, not only when the job comes by.
  await house.as("ana", () => contract.change(one.id, { paper: null }));
  expect(await seen("ana", "roof")).toEqual([]);
  await house.as("ana", () => contract.remove(two.id));
  expect(await seen("ana", "cellar")).toEqual([]);
  await read();
  const left = await house.machine.rows('select from "contract_paper"');
  expect(left).toHaveLength(0);
});

test("files in a list are found too, and an id that only stands in a text is none", async () => {
  const [hers, his] = await Promise.all(
    [
      ["ana", "The plan of the attic."],
      ["ben", "His secret recipe."],
    ].map(([who, words]) =>
      house.as(who!, () => storage.put(`${who}.pdf`, new Blob([pdfOf(words!)]))),
    ),
  );
  const { id } = await house.as("ana", () =>
    contract.create({ title: "attic", more: [{ about: his!.id, paper: hers!.id }] }),
  );
  await read();
  const seen = (words: string) => house.as("ana", () => find(words, { in: [papers] }));
  expect(await seen("attic")).toMatchObject([{ title: "ana", text: "The plan of the attic." }]);
  expect(await seen("recipe")).toEqual([]);
  await house.as("ana", () => contract.change(id, { more: [] }));
  expect(await seen("attic")).toEqual([]);
});
