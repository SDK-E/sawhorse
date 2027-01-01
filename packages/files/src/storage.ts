import { Readable } from "node:stream";
import { field, model, SawhorseError } from "@sdk-e/sawhorse-core";
import { storeAt, onceRead, webOf, type Place, type Store } from "./store.ts";

/** A file is a record like any other. Its content lies elsewhere, under the same id. */
export const storedFile = model({
  name: "stored-file",
  title: "File",
  description: "A file: its name, its size in bytes and its type.",
  fields: {
    name: field.text().min(1).max(255),
    size: field.number().int().min(0),
    /** Empty until all of it has arrived. */
    type: field.text().optional(),
  },
});
/** The record of a file: its `id`, `name`, `size`, `type` and `owner`. */
export type StoredFile = Awaited<ReturnType<typeof storedFile.get>>;

let kept: { place?: Place; store?: Promise<Store> } = {};
/** One program is one project, and that has one place for its files. */
export const keepIn = (place: Place): void => void (kept = { place });
export const theStore = (): Promise<Store> => (kept.store ??= storeAt(kept.place));

export const PICTURE = /^image\/(?!svg)/;
/** What a browser may show inside a page. Everything else is only downloaded. */
export const SHOWN = /^(image\/(?!svg)|audio\/|video\/|application\/pdf$)/;
/** How much of a file says what it is. */
export const HEAD = { start: 0, end: 65_535 };
/** What a file is. Its bytes say it. What somebody claims only counts where nothing can happen with it. */
export async function typeOf(head: Uint8Array, claimed = ""): Promise<string> {
  const { fileTypeFromBuffer } = await import("file-type");
  const found = (await fileTypeFromBuffer(head))?.mime;
  if (found && found !== "application/zip") return found;
  const said = /^[\w.+-]+\/[\w.+-]+$/.test(claimed) && !SHOWN.test(claimed) ? claimed : undefined;
  return said ?? found ?? "application/octet-stream";
}

/** Files, for the project's own code. Works inside `execute`. */
export const storage = {
  /** Keeps a file, for whoever asks or for its `owner`. Put its `id` in a field of a record, and whoever may read that may have the file. */
  async put(
    name: string,
    content: string | Uint8Array<ArrayBuffer> | Blob,
    options: { owner?: string } = {},
  ): Promise<StoredFile> {
    const [store, { Upload }] = await Promise.all([theStore(), import("@tus/server")]);
    const all = new Blob([content]);
    const claimed = content instanceof Blob ? content.type : "text/plain";
    const type = await typeOf(await all.slice(0, HEAD.end).bytes(), claimed);
    const file = await storedFile.create({ name, size: all.size, type, ...options });
    await store.create(new Upload({ id: file.id, size: all.size, offset: 0 }));
    await store.write(Readable.fromWeb(all.stream() as never), file.id, 0);
    return file;
  },
  /**
   * A file, with its `content` to read: `await file.content.text()`, `.bytes()`, or as a stream in `.body`. With a `part` only its
   * bytes from `start` up to and without `end`, as in `slice`. Throws `not_found` for one this person may not have.
   */
  async get(
    id: string,
    part?: { start?: number; end?: number },
  ): Promise<StoredFile & { content: Response }> {
    const file = await storedFile.get(id);
    const store = await theStore();
    await store.has(id);
    const { start = 0, end = file.size } = part ?? {};
    const last = Math.min(end, file.size) - 1;
    if (!(Number.isInteger(start) && Number.isInteger(end) && start >= 0))
      throw new SawhorseError(
        "invalid_input",
        "A part of a file begins and ends at whole numbers of bytes.",
      );
    const open = () => store.open(id, part && { start, end: last });
    // From its end on there is nothing, and a store would call that a mistake.
    const content = start > last ? null : webOf(onceRead(open));
    return { ...file, content: new Response(content) };
  },
  /** Removes a file. Only its owner may. Its content stays for 30 days, so that it can be taken back. */
  remove: (id: string): Promise<void> => storedFile.remove(id),
};
