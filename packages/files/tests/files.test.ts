import { randomBytes } from "node:crypto";
import { readdirSync, readlinkSync, rmSync } from "node:fs";
import { join } from "node:path";
import { forget, sql, undo } from "@sdk-e/sawhorse-core";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { storage } from "../src/index.ts";
import { storedFile } from "../src/storage.ts";
import {
  album,
  article,
  badLine,
  binder,
  build,
  letter,
  PIXEL,
  send as sendTo,
  tool,
  type House,
  type Sending,
} from "./house.ts";

let house: House;
beforeAll(async () => void (house = await build({ maxSize: 5_000_000 })));
afterAll(() => house.close());

const get = (id: string, who: string, headers = {}) =>
  fetch(`${house.url}/${id}`, { headers: { "x-who": who, ...headers } });
const send = (who: string, content: Buffer, metadata: object, more: Sending = {}) =>
  sendTo(house.url, who, content, metadata, more);
const older = (days: number) =>
  house.machine.rows(`update sawhorse.content set unused = unused - interval '${days} days'`);

test("what the project puts there comes back whole, and only to its owner", async () => {
  const kept = await house.run("ana", () => storage.put("né 1's.png", PIXEL));
  expect(kept).toMatchObject({
    name: "né 1's.png",
    size: PIXEL.length,
    type: "image/png",
    owner: "ana",
  });
  const got = await get(kept.id, "ana");
  expect(Buffer.from(await got.arrayBuffer())).toEqual(PIXEL);
  expect(got.headers.get("content-type")).toBe("image/png");
  expect(got.headers.get("content-disposition")).toBe(
    "inline; filename*=UTF-8''n%C3%A9%201%27s.png",
  );
  expect((await get(kept.id, "ben")).status).toBe(404);
  expect((await get("../../etc/passwd", "ana")).status).toBe(404);
  const text = () =>
    house.run("ana", async () =>
      (await storage.get(kept.id)).content.bytes().then((b) => b.length),
    );
  expect(await text()).toBe(PIXEL.length);
  await expect(house.run("ben", () => storage.get(kept.id))).rejects.toThrow("no such");
});

test("a file follows its record: whoever may read that may have it, and nobody can borrow it", async () => {
  const id = (await house.run("ana", () => storage.put("a.txt", "hello"))).id;
  // Ben knows the id, and still can't point to it.
  await expect(house.run("ben", () => tool.create({ title: "mine", photo: id }))).rejects.toThrow(
    "no such",
  );
  const secret = await house.run("ana", () => letter.create({ paper: id }));
  expect((await get(id, "ben")).status).toBe(404);
  const shown = await house.run("ana", () => tool.create({ title: "Saw", photo: id }));
  expect(await (await get(id, "ben")).text()).toBe("hello");
  expect((await get(id, "guest:7")).status).toBe(200);
  await house.run("ana", () => tool.change(shown.id, { photo: null }));
  expect((await get(id, "ben")).status).toBe(404);
  await house.run("ana", () => letter.remove(secret.id));
});

test("the rule for files asks with the rights of whoever asks, and lets nobody read or save another one's", async () => {
  const id = (await house.run("ana", () => storage.put("own.txt", "hello"))).id;
  await house.run("ana", () => letter.create({ paper: id }));
  const asks = (who: string, text: string, values: unknown[] = [id]) =>
    house.run(who, () => sql(text, values));
  const may = "select sawhorse.with_record($1) as may";
  expect(await asks("ana", may)).toEqual([{ may: true }]);
  for (const who of ["ben", "guest:7"]) {
    expect(await asks(who, may)).toEqual([{ may: false }]);
    expect(await asks(who, "select id from stored_file where id = $1")).toEqual([]);
    const taken = "update stored_file set name = 'x', owner = 'ben' where id = $1 returning id";
    expect(await asks(who, taken).catch(() => [])).toEqual([]);
    expect(
      await asks(who, "delete from stored_file where id = $1 returning id").catch(() => []),
    ).toEqual([]);
    const made = "insert into stored_file (id, name, size, owner) values ($1, 'x', 1, 'ana')";
    await expect(asks(who, made, [`by-${who}`])).rejects.toThrow();
  }
  expect(
    await house.machine.rows("select name, owner from stored_file where id = $1", [id]),
  ).toEqual([{ name: "own.txt", owner: "ana" }]);
  const [rule] = await house.machine.rows<{ asOwner: boolean }>(
    `select prosecdef as "asOwner" from pg_proc where proname = 'with_record'`,
  );
  expect(rule).toEqual({ asOwner: false });
});

test("files open again where a step of the framework took everybody's rights to its functions", async () => {
  const id = (await house.run("ana", () => storage.put("open.txt", "hello"))).id;
  await house.machine.rows("revoke execute on all functions in schema sawhorse from public");
  await house.files.guard(); // as at each start
  expect(await (await get(id, "ana")).text()).toBe("hello");
  expect((await get(id, "ben")).status).toBe(404);
});

test("what could do harm in a page is only downloaded, whatever it says it is", async () => {
  const page = Buffer.from("<script>alert(1)</script>");
  const id = await send("ana", page, { filename: "x.png", filetype: "image/png" });
  const got = await get(id, "ana");
  expect(got.headers.get("content-type")).toBe("application/octet-stream");
  expect(got.headers.get("content-disposition")).toMatch(/^attachment/);
  expect(got.headers.get("x-content-type-options")).toBe("nosniff");
  const said = send("ana", page, { filename: "x.png", filetype: "image/png", picture: "yes" });
  await expect(said).rejects.toThrow("This is not a picture.");
});

test("a part of it, for players, and nothing when it is known already", async () => {
  const { id } = await house.run("ana", () => storage.put("a.txt", "0123456789"));
  const part = await get(id, "ana", { range: "bytes=2-4" });
  expect([part.status, part.headers.get("content-range"), await part.text()]).toEqual([
    206,
    "bytes 2-4/10",
    "234",
  ]);
  expect(await (await get(id, "ana", { range: "bytes=-3" })).text()).toBe("789");
  expect(await (await get(id, "ana", { range: "bytes=8-" })).text()).toBe("89");
  expect((await get(id, "ana", { range: "bytes=20-" })).status).toBe(416);
  expect((await get(id, "ana", { "if-none-match": `"${id}"` })).status).toBe(304);
  expect((await get(id, "ben", { "if-none-match": `"${id}"` })).status).toBe(404);
});

test("only who began an upload goes on with it, from where it was", async () => {
  const content = Buffer.alloc(3_000_000, "abcdefg");
  const about = { filename: "big.txt", filetype: "text/plain" };
  const id = await send("ana", content, about, { only: 1_000_000 });
  expect((await get(id, "ana")).status).toBe(404);
  const uploadUrl = `${house.url}/${id}`;
  // The client begins a new one when it hears that there is no such upload.
  expect(await send("ben", content, about, { uploadUrl })).not.toBe(id);
  let first = 0;
  const onProgress = (sent: number) => void (first ||= sent);
  expect(await send("ana", content, about, { uploadUrl, onProgress })).toBe(id);
  expect(first).toBeGreaterThanOrEqual(1_000_000);
  const got = await get(id, "ana");
  expect(got.headers.get("content-type")).toBe("text/plain");
  expect(Buffer.from(await got.arrayBuffer()).equals(content)).toBe(true);
});

test("a line that breaks again and again only makes it slower", async () => {
  const content = randomBytes(4_500_000);
  const line = await badLine(house.url, 1_000_000);
  const id = await sendTo(line.url, "ana", content, { filename: "r" }, { retry: true });
  line.stop();
  expect(line.cuts).toBeGreaterThan(2);
  expect(Buffer.from(await (await get(id, "ana")).arrayBuffer()).equals(content)).toBe(true);
});

test("too big is refused before anything is sent, and leaves nothing behind", async () => {
  const sending = send("zoe", Buffer.alloc(5_000_001), {});
  await expect(sending).rejects.toThrow(/413.*This file is too big\. One may have 4\.7 MB\./);
  const headers = { "x-who": "zoe", "tus-resumable": "1.0.0", "upload-defer-length": "1" };
  const said = await fetch(house.url, { method: "POST", headers });
  expect([said.status, await said.text()]).toEqual([400, "Say first how big the file is."]);
  expect(await house.run("zoe", () => storedFile.count())).toBe(0);
});

test("contents go when no record has had them for 30 days, not before", async () => {
  const [kept, sent] = [
    await house.run("cem", () => storage.put("k.txt", "keep")),
    await send("cem", PIXEL, { filename: "p.png" }),
  ];
  const record = await house.run("cem", () => tool.create({ title: "Vice", photo: sent }));
  await house.tidy();
  await older(40);
  await house.tidy();
  expect(house.contents()).toEqual(expect.arrayContaining([kept.id, sent]));
  await house.run("cem", () => tool.remove(record.id));
  await house.tidy();
  expect((await get(sent, "cem")).status).toBe(200);
  // Taken back within that time: as if nothing had been.
  const [call] = await house.machine.list({ who: "cem", limit: 1 });
  await house.run("cem", () => undo(call!.id));
  await house.tidy();
  await older(40);
  await house.tidy();
  expect((await get(sent, "ben")).status).toBe(200);
  await house.run("cem", () => tool.remove(record.id));
  await house.tidy();
  await older(40);
  await house.tidy();
  await house.tidy();
  expect(house.contents()).not.toContain(sent);
  expect(house.contents()).toContain(kept.id);
});

test("a removed file can be taken back, and a forgotten person's is gone with the next cleaning", async () => {
  const { id } = await house.run("dia", () => storage.put("d.txt", "mine"));
  await house.run("dia", () => storage.remove(id));
  expect((await get(id, "dia")).status).toBe(404);
  await house.tidy();
  const [call] = await house.machine.list({ who: "dia", limit: 1 });
  await house.run("dia", () => undo(call!.id));
  expect(await (await get(id, "dia")).text()).toBe("mine");
  await house.run("dia", () => forget("dia"));
  await house.tidy();
  expect(house.contents()).not.toContain(id);
});

test("a picture comes as small as a page needs it, made once, with the rights and the end of its file", async () => {
  const { default: sharp } = await import("sharp");
  const plain = { width: 1500, height: 1000, channels: 3, background: "#a63" } as const;
  // As a phone writes it: lying on its side, with a word on how to turn it.
  const photo = await sharp({ create: plain }).jpeg().withMetadata({ orientation: 6 }).toBuffer();
  const { id } = await house.run("eva", () => storage.put("a.jpg", new Blob([photo as never])));
  const small = await get(`${id}?width=300`, "eva");
  expect(small.headers.get("content-type")).toBe("image/webp");
  const content = await small.bytes();
  expect(await sharp(content).metadata()).toMatchObject({ width: 320, height: 480 });
  expect((await sharp(content).metadata()).orientation).toBeUndefined();
  expect(house.contents()).toContain(`${id}-320`);
  const etag = small.headers.get("etag")!;
  expect((await get(`${id}?width=320`, "eva", { "if-none-match": etag })).status).toBe(304);
  expect((await get(`${id}?width=320`, "ben")).status).toBe(404);
  // What can't be made small comes as it is.
  expect((await (await get(`${id}?width=9999`, "eva")).bytes()).length).toBe(photo.length);
  const broken = Buffer.concat([PIXEL.subarray(0, 40), randomBytes(50)]);
  const odd = await house.run("eva", () => storage.put("b.png", new Blob([broken])));
  expect((await (await get(`${odd.id}?width=320`, "eva")).bytes()).length).toBe(broken.length);

  await house.run("eva", () => forget("eva"));
  await house.tidy();
  expect(house.contents().filter((name) => name.startsWith(id))).toEqual([]);
});

test("a picture whose content is lost is not found, and the program goes on", async () => {
  const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
  const { id } = await house.run("eva", () => storage.put("a.png", PIXEL));
  rmSync(join(house.folder, id));
  for (const asked of [`${id}?width=160`, id, `${id}?width=160`])
    expect((await get(asked, "eva")).status).toBe(404);
  await expect(house.run("eva", () => storage.get(id))).rejects.toThrow("content");
  expect(warned.mock.calls.flat()).toEqual([expect.stringContaining(id)]);
  const other = await house.run("eva", () => storage.put("b.png", PIXEL));
  expect((await get(other.id, "eva")).status).toBe(200);
  warned.mockRestore();
});

/** The files of this house that are open in this program. */
const openNow = () =>
  readdirSync("/proc/self/fd").filter((one) => {
    try {
      return readlinkSync(`/proc/self/fd/${one}`).startsWith(house.folder);
    } catch {
      return false; // closed meanwhile
    }
  });

test("a file that nobody reads is not open, and one that somebody stops reading is closed", async () => {
  const large = Buffer.concat([PIXEL, randomBytes(4_000_000)]);
  const { id } = await house.run("eva", () => storage.put("a.png", new Blob([large])));
  const seen = await house.run("eva", async () => {
    const got = await Promise.all(Array.from({ length: 50 }, () => storage.get(id)));
    await new Promise((done) => setTimeout(done, 100));
    return { open: openNow(), bytes: (await got[0]!.content.bytes()).length };
  });
  expect(seen).toEqual({ open: [], bytes: large.length });

  for (let n = 0; n < 20; n++) {
    const stop = new AbortController();
    const headers = { "x-who": "eva" };
    const answer = await fetch(`${house.url}/${id}`, { headers, signal: stop.signal });
    if (n % 2) await answer.body!.getReader().read();
    stop.abort();
  }
  await vi.waitFor(() => expect(openNow()).toEqual([]));
});

test("a part of a file is read from the middle, as slice does, and only by who may have the file", async () => {
  const kept = await house.run("ana", () => storage.put("film.txt", "0123456789"));
  const read = (part: object, who = "ana") =>
    house.run(who, async () => (await storage.get(kept.id, part)).content.text());
  expect(await read({ start: 3, end: 6 })).toBe("345");
  expect(await read({ start: 7 })).toBe("789");
  expect(await read({ end: 2 })).toBe("01");
  expect(await read({ start: 8, end: 99 })).toBe("89");
  expect(await read({ start: 10 })).toBe("");
  await expect(read({ start: -1 })).rejects.toThrow("whole numbers");
  await expect(read({ start: 1 }, "ben")).rejects.toThrow("no such");
});

test("files in a list follow their record too, also deep inside, and aren't cleared away", async () => {
  const put = (who: string) => house.run(who, () => storage.put(`${who}.txt`, who));
  const [one, two, his] = [await put("dora"), await put("dora"), await put("emil")];
  const made = await house.run("dora", () =>
    album.create({ pictures: [one.id], pages: [{ text: "Front", picture: two.id }] }),
  );
  expect((await get(one.id, "ben")).status).toBe(200);
  expect(await (await get(two.id, "guest:7")).text()).toBe("dora");
  expect((await get(his.id, "ben")).status).toBe(404);
  await expect(house.run("ben", () => album.create({ pictures: [his.id] }))).rejects.toThrow(
    "no such",
  );
  const diary = await house.run("emil", () => binder.create({ papers: [his.id] }));
  expect((await get(his.id, "ben")).status).toBe(404);
  // As an upload: nothing keeps it but the record.
  await house.machine.rows("update sawhorse.content set keep = false");
  await house.tidy();
  await older(40);
  await house.tidy();
  for (const { id } of [one, two, his]) expect(house.contents()).toContain(id);
  await house.run("dora", () => album.change(made.id, { pages: null }));
  expect((await get(two.id, "ben")).status).toBe(404);
  await house.run("emil", () => binder.remove(diary.id));
});

const shows = (id: string) => `A rose:\n\n![Rose](/api/files/${id})`;
test("a picture in a formatted text follows its record, and isn't cleared away", async () => {
  const put = (who: string) => house.run(who, () => storage.put(`${who}.txt`, who));
  const [one, two, his] = [await put("dora"), await put("dora"), await put("emil")];
  const made = await house.run("dora", () =>
    article.create({ body: shows(one.id), notes: [{ said: shows(`${two.id}?width=640`) }] }),
  );
  expect((await get(one.id, "ben")).status).toBe(200);
  expect(await (await get(two.id, "guest:7")).text()).toBe("dora");
  await expect(house.run("ben", () => article.create({ body: shows(his.id) }))).rejects.toThrow(
    "no such",
  );
  await house.machine.rows("update sawhorse.content set keep = false");
  await house.tidy();
  await older(40);
  await house.tidy();
  await house.tidy(); // the record first, then its content
  for (const { id } of [one, two]) expect(house.contents()).toContain(id);
  expect(house.contents()).not.toContain(his.id);
  await house.run("dora", () => article.change(made.id, { body: "No rose." }));
  expect((await get(one.id, "ben")).status).toBe(404);
});

test("a picture in a text from before this version counts from the first start on", async () => {
  // As that one left it: no index, nobody asks the texts, and the file waits to be cleared away since long.
  await house.machine.rows("drop index article_body_texts");
  await house.machine.rows(
    `create or replace function sawhorse.with_record(text) returns boolean language plpgsql as $$ begin return false; end $$`,
  );
  const { id } = await house.run("dora", () => storage.put("old.txt", "old"));
  await house.run("dora", () => article.create({ body: shows(id) }));
  expect((await get(id, "ben")).status).toBe(404);
  await house.machine.rows(
    "update sawhorse.content set keep = false, unused = now() - interval '40 days' where id = $1",
    [id],
  );
  await house.files.guard();
  expect((await get(id, "ben")).status).toBe(200);
  for (let night = 0; night < 3; night++) await house.tidy();
  expect(house.contents()).toContain(id);
});

test("whoever may not see the record gets none of its files: not in a list, not moved, not taken out", async () => {
  const put = (who: string) => house.run(who, () => storage.put(`${who}.txt`, who));
  const [first, second] = [(await put("fay")).id, (await put("fay")).id];
  /** Every way to a file: its address, a small one, only its head, from an action, and into a record of one's own. */
  const ways = async (id: string, who: string) => [
    (await get(id, who)).status,
    (await get(`${id}?width=160`, who)).status,
    (await fetch(`${house.url}/${id}`, { method: "HEAD", headers: { "x-who": who } })).status,
    await house
      .run(who, () => storage.get(id))
      .then(
        () => 200,
        () => 404,
      ),
    await house
      .run(who, () => binder.create({ papers: [id] }))
      .then(
        ({ id: made }) => house.run(who, () => binder.remove(made)).then(() => 200),
        () => 404,
      ),
  ];
  const none = [404, 404, 404, 404, 404];
  const all = [200, 200, 200, 200, 200];
  const secret = await house.run("fay", () => binder.create({ papers: [first, second] }));
  const closed = async (...ids: string[]) => {
    for (const id of ids)
      for (const who of ["gil", "guest:9"]) expect(await ways(id, who)).toEqual(none);
  };
  await closed(first, second);
  // Moved inside the list.
  await house.run("fay", () => binder.change(secret.id, { papers: [second, first] }));
  await closed(first, second);
  // Into a record that everybody may see: that one is open, the other isn't.
  const shown = await house.run("fay", () => album.create({ pictures: [first] }));
  expect(await ways(first, "gil")).toEqual(all);
  await closed(second);
  // Taken out of it again: closed, though others had it and know its address.
  await house.run("fay", () => album.change(shown.id, { pictures: [] }));
  await closed(first, second);
  // Out of every list, and with the record gone: still only hers.
  await house.run("fay", () => binder.change(secret.id, { papers: [second] }));
  await closed(first, second);
  await house.run("fay", () => binder.remove(secret.id));
  await closed(first, second);
  expect(await ways(first, "fay")).toEqual(all);
});

test("a file in a list is found by an index, whoever asks", async () => {
  const [{ plan }] = (await house.machine.rows(
    `select indexdef as plan from pg_indexes where tablename = 'album' and indexdef like '%gin%'`,
  )) as [{ plan: string }];
  expect(plan).toContain("pictures");
});
