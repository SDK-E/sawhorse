import { randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { access, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";
import { SawhorseError } from "@sdk-e/sawhorse-core";
import type { S3Store } from "@tus/s3-store";
import type { DataStore } from "@tus/server";

/** A bucket of any company that speaks S3: its name, its `endpoint`, and what else Amazon's own library takes. */
export type Bucket = ConstructorParameters<typeof S3Store>[0]["s3ClientConfig"];
/** A folder or a bucket. A project may say it later. */
export type Place = string | Bucket | undefined;
/** The first and the last byte. */
export type Part = { start: number; end: number };
/** Where the contents lie, each under the id of its record. */
export type Store = DataStore & {
  /** Throws `not_found` when it is gone. */
  has(id: string): Promise<unknown>;
  /** For who reads it now. */
  open(id: string, part?: Part): Promise<Readable>;
  /** Something small under this name, whole or not there at all. */
  find(name: string): Promise<Uint8Array<ArrayBuffer> | undefined>;
  keep(name: string, content: Uint8Array): Promise<unknown>;
  drop(name: string): Promise<unknown>;
};

/** Its library is loaded with the first file, so a project at rest doesn't carry it. */
export const storeAt = async (place: Place): Promise<Store> => {
  if (place) return typeof place === "string" ? inFolder(place) : inBucket(place);
  throw new SawhorseError("not_configured", "This project has no place for its files yet.");
};

const told = new Set<string>();
/** A file that should lie here and doesn't is not found, and the log says it once. Any other trouble stays what it is. */
const isLost = (id: string) => (error: Error & { code?: string }) => {
  if (error.code !== "ENOENT" && !/^(NoSuchKey|NotFound)$/.test(error.name)) throw error;
  if (!told.has(id)) console.warn(`The content of the file ${id} is gone from its place.`);
  told.add(id);
  throw new SawhorseError("not_found", "The content of this file is gone.");
};

async function inFolder(directory: string): Promise<Store> {
  const { FileStore } = await import("@tus/file-store");
  const has = (id: string) => access(join(directory, id)).catch(isLost(id));
  const open: Store["open"] = async (id, part) => {
    await has(id); // a stream would only find out later, where nobody hears it
    return onceRead(async () => createReadStream(join(directory, id), part));
  };
  return Object.assign(new FileStore({ directory }), {
    has,
    open,
    find: (name: string) => readFile(join(directory, name)).catch(() => undefined),
    // Under another name first: nobody reads half of it.
    async keep(name: string, content: Uint8Array) {
      const half = join(directory, `${name}.${randomUUID()}`);
      await writeFile(half, content);
      await rename(half, join(directory, name));
    },
    drop: (name: string) => rm(join(directory, name), { force: true }),
  });
}

async function inBucket(config: Bucket): Promise<Store> {
  const { S3Store: Kept } = await import("@tus/s3-store");
  class InBucket extends Kept {
    has = (Key: string) => this.client.headObject({ Bucket: this.bucket, Key }).catch(isLost(Key));
    async open(Key: string, part?: Part): Promise<Readable> {
      const Range = part && `bytes=${part.start}-${part.end}`;
      const found = this.client.getObject({ Bucket: this.bucket, Key, Range });
      return (await found.catch(isLost(Key))).Body as Readable;
    }
    find = (Key: string) =>
      this.client.getObject({ Bucket: this.bucket, Key }).then(
        async ({ Body }) => new Uint8Array(await Body!.transformToByteArray()),
        () => undefined,
      );
    keep = (Key: string, Body: Uint8Array) =>
      this.client.putObject({ Bucket: this.bucket, Key, Body });
    drop = (Key: string) => this.client.deleteObject({ Bucket: this.bucket, Key });
    /** The library stops at an upload that is complete, and leaves the file. */
    override async remove(id: string): Promise<void> {
      await super.remove(id).catch(mustBeGone);
      for (const one of [id, this.infoKey(id)]) await this.drop(one);
    }
  }
  // Without tags: only Amazon has them. The name of the bucket in the path: the others all take that.
  return new InBucket({ s3ClientConfig: { forcePathStyle: true, ...config }, useTags: false });
}

/** Opens something only when somebody begins to read. What nobody reads would stay open for good. */
export const onceRead = (open: () => Promise<Readable>): Readable =>
  Readable.from(
    (async function* () {
      yield* await open();
    })(),
    { objectMode: false },
  );

/** As a web page and `fetch` take it. Nothing is read ahead. */
export const webOf = (content: Readable): ReadableStream<Uint8Array<ArrayBuffer>> =>
  Readable.toWeb(content, { strategy: { highWaterMark: 0 } }) as never;
/** What isn't there needs no removing. */
export const mustBeGone = (error: { status_code?: number }): void => {
  if (error.status_code !== 404 && error.status_code !== 410) throw error;
};
