import { randomBytes } from "node:crypto";
import { S3Store } from "@tus/s3-store";
import { afterAll, beforeAll, expect, test } from "vitest";
import { storage } from "../src/index.ts";
import { badLine, build, PIXEL, send, tool, type House } from "./house.ts";
import { startS3 } from "./s3.ts";

// With S3_ENDPOINT: the same against any other server that speaks S3, with a bucket "files".
const { endpoint, stop: stopS3 } = await startS3();
const place = {
  bucket: "files",
  endpoint: process.env["S3_ENDPOINT"] ?? endpoint,
  region: "us-east-1",
  credentials: { accessKeyId: "S3RVER", secretAccessKey: "S3RVER" },
};
let house: House;
beforeAll(async () => void (house = await build({ place })));
afterAll(async () => {
  await house.close();
  stopS3();
});
const get = (id: string, who: string, headers = {}) =>
  fetch(`${house.url}/${id}`, { headers: { "x-who": who, ...headers } });

test("a bucket does what a folder does, with the same code", async () => {
  const { url, run, machine, tidy } = house;
  const { id } = await run("ana", () => storage.put("a.txt", "0123456789"));
  expect(await (await get(id, "ana")).text()).toBe("0123456789");
  expect(await (await get(id, "ana", { range: "bytes=2-4" })).text()).toBe("234");
  expect((await get(id, "ben")).status).toBe(404);
  await run("ana", () => tool.create({ title: "Saw", photo: id }));
  expect((await get(id, "ben")).status).toBe(200);
  const empty = await run("ana", () => storage.put("none.txt", ""));
  expect(await (await get(empty.id, "ana")).text()).toBe("");

  // Bigger than two parts of S3, over a line that breaks in the middle of one.
  const content = Buffer.concat([PIXEL, randomBytes(19_000_000)]);
  const line = await badLine(url, 6_000_000);
  const sent = await send(line.url, "ana", content, { filename: "p.png" }, { retry: true });
  line.stop();
  expect(line.cuts).toBeGreaterThan(1);
  const got = await get(sent, "ana");
  expect(got.headers.get("content-type")).toBe("image/png");
  expect(Buffer.from(await got.arrayBuffer()).equals(content)).toBe(true);

  const { client } = new S3Store({
    s3ClientConfig: { ...place, forcePathStyle: true },
  }) as unknown as {
    client: { listObjectsV2: (of: object) => Promise<{ Contents?: { Key: string }[] }> };
  };
  const keys = async () =>
    (await client.listObjectsV2({ Bucket: "files" })).Contents?.map(({ Key }) => Key) ?? [];
  expect(await keys()).toEqual(expect.arrayContaining([id, sent]));
  await tidy();
  await machine.rows("update sawhorse.content set unused = unused - interval '40 days'");
  await tidy();
  await tidy();
  const left = await keys();
  expect(left).toContain(id);
  expect(left.filter((one) => one.startsWith(sent))).toEqual([]);
}, 60_000);

test("what is gone from the bucket is not found", async () => {
  const { id } = await house.run("eva", () => storage.put("a.png", PIXEL));
  const { client } = new S3Store({
    s3ClientConfig: { ...place, forcePathStyle: true },
  }) as unknown as { client: { deleteObject: (of: object) => Promise<unknown> } };
  await client.deleteObject({ Bucket: "files", Key: id });
  expect((await get(`${id}?width=160`, "eva")).status).toBe(404);
  expect((await get(id, "eva")).status).toBe(404);
});

test("a small picture lies in the bucket beside its file", async () => {
  const { default: sharp } = await import("sharp");
  const plain = { width: 900, height: 600, channels: 3, background: "#a63" } as const;
  const photo = await sharp({ create: plain }).png().toBuffer();
  const { id } = await house.run("eva", () => storage.put("a.png", new Blob([photo as never])));
  const first = await (await get(`${id}?width=160`, "eva")).bytes();
  const again = await (await get(`${id}?width=160`, "eva")).bytes();
  expect((await sharp(again).metadata()).width).toBe(160);
  expect(again).toEqual(first);
});
