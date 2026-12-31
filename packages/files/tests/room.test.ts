import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { storage } from "../src/index.ts";
import { storedFile } from "../src/storage.ts";
import { build, send as sendTo } from "./house.ts";
import { startPostgres } from "./postgres.ts";

test("a person keeps as much as they may, also with many uploads at once, and the limits may change", async () => {
  const limits = { all: 3000 as number | undefined, one: 2000, often: "9 per hour" as const };
  const own = await build({
    maxPerPerson: () => limits.all,
    maxSize: () => limits.one,
    limit: () => limits.often,
  });
  const put = (who: string, size: number) => sendTo(own.url, who, Buffer.alloc(size, "a"), {});
  try {
    const all = await Promise.allSettled([1, 2, 3, 4, 5].map(() => put("ana", 1000)));
    expect(all.filter(({ status }) => status === "fulfilled")).toHaveLength(3);
    await expect(put("ana", 1)).rejects.toThrow(
      /429.*There is no room for this file\. You may keep 2\.9 kB in all, and 0 bytes are left\./,
    );
    await put("ben", 1000);
    const [first] = await own.run("ana", () => storedFile.list());
    await own.run("ana", () => storage.remove(first.id));
    await put("ana", 1000);
    limits.all = undefined;
    await put("ana", 1500);
    limits.one = 1000;
    await expect(put("ana", 1500)).rejects.toThrow("413");
    await expect(put("ana", 1)).rejects.toThrow("429");
  } finally {
    await own.close();
  }
});

test("thirty uploads that begin at once at two programs don't slip past the limit together", async () => {
  const postgres = await startPostgres();
  const place = mkdtempSync(join(tmpdir(), "room-"));
  const options = { place, maxPerPerson: 5000 };
  const one = await build(options, { database: postgres.url });
  const two = await build(options, { database: postgres.url });
  try {
    const sending = Array.from({ length: 30 }, (_, i) =>
      sendTo([one, two][i % 2]!.url, "ana", Buffer.alloc(1000, "a"), {}),
    );
    const all = await Promise.allSettled(sending);
    expect(all.filter(({ status }) => status === "fulfilled")).toHaveLength(5);
    expect(await one.machine.rows("select sum(size)::int as size from stored_file")).toEqual([
      { size: 5000 },
    ]);
  } finally {
    await Promise.all([one.close(), two.close()]);
    await postgres.stop();
  }
}, 30_000);

test("a file that turns out bigger than it said is stopped while it arrives", async () => {
  const own = await build({ maxPerPerson: 5000 });
  try {
    const about = { "x-who": "ana", "tus-resumable": "1.0.0" };
    const begun = await fetch(own.url, {
      method: "POST",
      headers: { ...about, "upload-length": "1000" },
    });
    const id = begun.headers.get("location")!.split("/").at(-1)!;
    const send = {
      ...about,
      "upload-offset": "0",
      "content-type": "application/offset+octet-stream",
    };
    const body = Buffer.alloc(4_000_000, "a");
    const said = await fetch(`${own.url}/${id}`, { method: "PATCH", headers: send, body }).catch(
      () => undefined,
    );
    expect(said?.ok ?? false).toBe(false);
    // Sent in pieces, nobody knows the length before.
    const pieces = new ReadableStream({
      start(control) {
        for (let i = 0; i < 40; i++) control.enqueue(body.subarray(0, 100_000));
        control.close();
      },
    });
    const how = { method: "PATCH", headers: send, body: pieces, duplex: "half" } as RequestInit;
    const later = await fetch(`${own.url}/${id}`, how).catch(() => undefined);
    expect(later?.ok ?? false).toBe(false);
    expect(readFileSync(join(own.folder, id)).length).toBeLessThanOrEqual(1000);
    expect((await own.run("ana", () => storedFile.get(id))).size).toBe(1000);
  } finally {
    await own.close();
  }
});
