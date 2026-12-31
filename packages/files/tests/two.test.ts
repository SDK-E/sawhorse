import { randomBytes } from "node:crypto";
import { connect, createServer, type AddressInfo, type Socket } from "node:net";
import { afterAll, beforeAll, expect, test } from "vitest";
import { build, send, type House } from "./house.ts";
import { startPostgres } from "./postgres.ts";
import { startS3 } from "./s3.ts";

/** One address with two programs behind it: after so many bytes a line is dead, and what comes then goes to the other one. */
async function balancer(urls: string[], bytes: number, silent: boolean) {
  const ports = urls.map((url) => Number(new URL(url).port));
  const [open, used] = [new Set<Socket>(), new Set<number>()];
  let cuts = 0;
  const server = createServer((near) => {
    const port = ports[cuts % ports.length]!;
    const far = connect(port, "127.0.0.1");
    let sent = 0;
    near.on("data", (piece) => {
      sent += piece.length;
      if (sent < bytes) return void far.write(piece);
      if (!near.destroyed) cuts++;
      used.add(port);
      near.destroy();
      // Silent: the program behind isn't told that the line is dead, as when a phone leaves the network.
      if (!silent) far.destroy();
    });
    far.pipe(near);
    open.add(far);
    for (const one of [near, far]) one.on("error", () => {});
  });
  await new Promise<void>((ready) => void server.listen(0, "127.0.0.1", ready));
  const stop = () => {
    for (const one of open) one.destroy();
    server.close();
  };
  const { port } = server.address() as AddressInfo;
  return { url: `http://127.0.0.1:${port}/api/files`, used, stop };
}

const s3 = await startS3();
const credentials = { accessKeyId: "S3RVER", secretAccessKey: "S3RVER" };
const bucket = {
  bucket: "files",
  endpoint: process.env["S3_ENDPOINT"] ?? s3.endpoint,
  region: "us-east-1",
  credentials,
};
let database: Awaited<ReturnType<typeof startPostgres>>;
beforeAll(async () => void (database = await startPostgres()));
afterAll(async () => {
  await database.stop();
  s3.stop();
});

test.each([
  ["a folder", false, false],
  ["a folder, silently", false, true],
  ["a bucket", true, false],
  ["a bucket, silently", true, true],
])(
  "an upload cut off at one program goes on at the other: %s",
  async (_, inBucket, silent) => {
    const first = await build(inBucket ? { place: bucket } : {}, { database: database.url });
    const place = inBucket ? bucket : first.folder;
    const second: House = await build({ place }, { database: database.url });
    const line = await balancer([first.url, second.url], 6_500_000, silent);
    const content = randomBytes(15_000_000);
    const id = await send(line.url, "ana", content, { filename: "r" }, { retry: true });
    line.stop();
    await new Promise((go) => setTimeout(go, 500));
    expect(line.used.size).toBe(2);
    for (const { url } of [first, second]) {
      const got = await fetch(`${url}/${id}`, { headers: { "x-who": "ana" } });
      expect(Buffer.from(await got.arrayBuffer()).equals(content)).toBe(true);
    }
    await first.close();
    await second.close();
  },
  40_000,
);
