import { createHash } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import type { Source } from "../src/files.ts";
import { modelOf } from "../src/meaning.ts";

/** A model of five words, each with a number of its own. */
const SMALL = new URL("small/", import.meta.url);
const NAMES = ["model.onnx", "tokenizer.json", "tokenizer_config.json"];
const asked: string[] = [];
let down = false;
const server = createServer((request, answer) => {
  asked.push(request.url!);
  answer.statusCode = down ? 503 : 200;
  answer.end(readFileSync(new URL(`.${request.url}`, SMALL)));
});
let small: Source;
beforeAll(async () => {
  vi.spyOn(console, "info").mockImplementation(() => {});
  await new Promise<void>((done) => server.listen(0, done));
  const files = NAMES.map((path) => {
    const sha256 = createHash("sha256")
      .update(readFileSync(new URL(path, SMALL)))
      .digest("hex");
    return [path, { path, sha256 }] as const;
  });
  const from = `http://localhost:${(server.address() as AddressInfo).port}`;
  small = { name: "small", from, files: Object.fromEntries(files) };
});
afterAll(() => {
  vi.restoreAllMocks();
  server.close();
});
const empty = () => mkdtempSync(join(tmpdir(), "meaning-"));

test("the mean of the words is what a text means, however long its neighbours are", async () => {
  const model = modelOf(small, { folder: empty() });
  const { embeddings } = await model.doEmbed({ values: ["Red", "red green blue green", ""] });
  expect(embeddings).toEqual([
    [1, 0, 0],
    [0.25, 0.5, 0.25],
    [0, 0, 0],
  ]);
});

test("it is fetched once, and again when that failed", async () => {
  const folder = empty();
  down = true;
  const model = modelOf(small, { folder });
  await expect(model.doEmbed({ values: ["red"] })).rejects.toThrow("gives 503");
  down = false;
  await Promise.all([model.doEmbed({ values: ["red"] }), model.doEmbed({ values: ["blue"] })]);
  asked.length = 0;
  await modelOf(small, { folder }).doEmbed({ values: ["green"] });
  expect(asked).toEqual([]);
  expect(readdirSync(join(folder, "small")).toSorted()).toEqual(NAMES);
});

test("a file that is another one isn't used", async () => {
  const folder = empty();
  const files = { ...small.files, "model.onnx": { path: "model.onnx", sha256: "0" } };
  const model = modelOf({ ...small, files }, { folder });
  await expect(model.doEmbed({ values: ["red"] })).rejects.toThrow("isn't what it was");
  expect(readdirSync(join(folder, "small"))).not.toContain("model.onnx");
});
