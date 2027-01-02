import { expect, test, vi } from "vitest";
import { chunkText, estimateTokens, measure, redact, toMarkdownTable } from "../src/index.ts";

test("a long text is cut where it breathes, and nothing of it is lost", () => {
  const paragraph = "A bed is dug in March. It is watered in May. In June it is full of beans.";
  const text = Array.from({ length: 30 }, (_, at) => `${at}. ${paragraph}`).join("\n\n");
  const chunks = chunkText(text, { tokens: 100 });
  expect(chunks.every((one) => estimateTokens(one) <= 100 && one.endsWith("beans."))).toBe(true);
  expect(chunks.join("\n\n")).toBe(text);
  // With an overlap each begins with the end of the one before.
  const over = chunkText(text, { tokens: 100, overlap: 30 });
  for (const [at, one] of over.entries())
    if (at > 0) expect(over[at - 1]).toContain(one.split("\n\n")[0]);
  // Not even one endless word is too much.
  expect(chunkText("x".repeat(5000), { tokens: 50 }).join("")).toHaveLength(5000);
  expect(chunkText("  \n ")).toEqual([]);
  expect(() => chunkText("a", { tokens: 10, overlap: 10 })).toThrow("smaller");
});

test("what nobody else should read is hidden, and what only looks alike stays", () => {
  const hidden = [
    ["card 4242 4242 4242 4242, please", "card [card], please"],
    ["FR14 2004 1010 0505 0001 3M02 606.", "[iban]."],
    ["postgres://app:s3cr3tpw@db/x", "postgres://app:[key]@db/x"],
    ['{"password":"hunter22","name":"Ana"}', '{"password":"[key]","name":"Ana"}'],
    ["Authorization: Bearer abc.def-ghi_jkl123", "Authorization: Bearer [key]"],
  ];
  for (const [text, safe] of hidden) expect(redact(text!)).toBe(safe);
  for (const text of [
    "order 1234567890123456 on 2027-01-02T01:15:20Z",
    "the token: a small coin",
    "pi is 3.14159265358979323",
  ])
    expect(redact(text)).toBe(text);
});

test("a cell keeps its table whole", () => {
  expect(toMarkdownTable([{ a: "x|y\nz", b: { c: 1 } }, { b: null }])).toBe(
    '| a | b |\n| --- | --- |\n| x\\|y z | {"c":1} |\n|  |  |',
  );
  expect(toMarkdownTable([])).toBe("");
});

test("how long it took is said, also when it failed", async () => {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  expect(await measure("sum", () => 3)).toBe(3);
  await expect(measure("fall", () => Promise.reject(new Error("no")))).rejects.toThrow("no");
  const said = log.mock.calls.map(([words]) => String(words).replace(/\d+/, "N"));
  log.mockRestore();
  expect(said).toEqual(["sum took N ms", "fall failed after N ms"]);
});
