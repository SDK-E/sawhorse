import { SawhorseError, type Asker, type Machine } from "@sdk-e/sawhorse-core";
import { smaller } from "./small.ts";
import { SHOWN, storedFile, theStore, type StoredFile } from "./storage.ts";
import { webOf, type Part } from "./store.ts";

/** The part a player asks for: `bytes=0-99`, `bytes=100-` or the last ones, `bytes=-100`. */
function partOf(asked: string | null, size: number): Part | undefined {
  const [, from, to] = /^bytes=(\d*)-(\d*)$/.exec(asked ?? "") ?? [];
  if (!from && !to) return undefined;
  const start = from ? Number(from) : Math.max(0, size - Number(to));
  const end = from && to ? Math.min(Number(to), size - 1) : size - 1;
  if (start <= end) return { start, end };
  throw new SawhorseError("invalid_input", `This file has ${size} bytes.`, { status: 416 });
}

const headersOf = ({ id, name, type = "" }: StoredFile) => ({
  "accept-ranges": "bytes",
  // Asked again each time: who may have it can change. The content never does.
  "cache-control": "private, no-cache",
  "content-disposition": `${SHOWN.test(type) ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(name).replaceAll("'", "%27")}`,
  "content-type": type,
  etag: `"${id}"`,
  "x-content-type-options": "nosniff",
});

type Small = NonNullable<Awaited<ReturnType<typeof smaller>>>;
function giveSmall(request: Request, file: StoredFile, { name, content }: Small): Response {
  const plain = { ...file, id: name, name: `${file.name}.webp`, type: "image/webp" };
  const { "accept-ranges": _, ...headers } = headersOf(plain);
  const has = request.headers.get("if-none-match") === headers.etag;
  if (has) return new Response(null, { status: 304, headers });
  return new Response(new Uint8Array(content), { headers });
}

/** A file, for whoever may read a record that has it. */
export async function give(machine: Machine, request: Request, by: Asker): Promise<Response> {
  const id = new URL(request.url).pathname.split("/")[3] ?? "";
  const file = await machine.read(by, () => storedFile.get(id));
  if (!file.type) throw new SawhorseError("not_found", "This file has not arrived yet.");
  const small = await smaller(file, new URL(request.url).searchParams.get("width"));
  if (small) return giveSmall(request, file, small);
  const headers = headersOf(file);
  if (request.headers.get("if-none-match") === headers.etag)
    return new Response(null, { status: 304, headers });
  const part = partOf(request.headers.get("range"), file.size);
  const { start, end } = part ?? { start: 0, end: file.size - 1 };
  const more = {
    ...headers,
    "content-length": String(end - start + 1),
    ...(part && { "content-range": `bytes ${start}-${end}/${file.size}` }),
  };
  const body = request.method === "HEAD" ? null : await (await theStore()).open(id, part);
  return new Response(body && webOf(body), { status: part ? 206 : 200, headers: more });
}
