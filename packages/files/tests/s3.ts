import { createHash, randomUUID } from "node:crypto";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { buffer } from "node:stream/consumers";

interface Kept {
  content: Buffer;
  headers: Record<string, string>;
}
interface Pieces {
  key: string;
  parts: Map<number, Buffer>;
}
type Said = [status: number, body?: string | Buffer, headers?: Record<string, string>];

const tagOf = (content: Buffer) => `"${createHash("md5").update(content).digest("hex")}"`;
const missing = (what: string): Said => [404, `<Error><Code>${what}</Code></Error>`];

/** What is sent as a stream comes in chunks, each with its length before it. */
function plain({ headers }: IncomingMessage, sent: Buffer): Buffer {
  if (!headers["x-amz-decoded-content-length"]) return sent;
  const found: Buffer[] = [];
  for (let at = 0; ;) {
    const from = sent.indexOf("\r\n", at) + 2;
    const length = Number.parseInt(sent.toString("latin1", at, from), 16);
    if (!length) return Buffer.concat(found);
    found.push(sent.subarray(from, from + length));
    at = from + length + 2;
  }
}

/** An upload in pieces, as S3 has it. Once it is complete, nobody knows it any more. */
function inPieces(files: Map<string, Kept>, uploads: Map<string, Pieces>) {
  return (method: string, key: string, query: URLSearchParams, content: Buffer): Said => {
    if (query.has("uploads")) {
      const id = randomUUID();
      uploads.set(id, { key, parts: new Map() });
      return [200, `<R><Key>${key}</Key><UploadId>${id}</UploadId></R>`];
    }
    const id = query.get("uploadId")!;
    const upload = uploads.get(id);
    if (!upload) return missing("NoSuchUpload");
    const parts = [...upload.parts].toSorted(([a], [b]) => a - b);
    if (method === "PUT") {
      upload.parts.set(Number(query.get("partNumber")), content);
      return [200, "", { etag: tagOf(content) }];
    }
    if (method === "GET") {
      const lines = parts.map(
        ([n, { length }]) =>
          `<Part><PartNumber>${n}</PartNumber><Size>${length}</Size><ETag>x</ETag></Part>`,
      );
      return [200, `<R>${lines.join("")}<IsTruncated>false</IsTruncated></R>`];
    }
    uploads.delete(id);
    if (method === "DELETE") return [204];
    files.set(key, { content: Buffer.concat(parts.map(([, part]) => part)), headers: {} });
    return [200, `<R><Key>${key}</Key></R>`];
  };
}

function one(files: Map<string, Kept>, ask: IncomingMessage, key: string, content: Buffer): Said {
  if (ask.method === "PUT") {
    const meta = Object.entries(ask.headers).filter(([name]) => name.startsWith("x-amz-meta-"));
    files.set(key, { content, headers: Object.fromEntries(meta) as Record<string, string> });
    return [200, "", { etag: tagOf(content) }];
  }
  if (ask.method === "DELETE") return [files.delete(key) ? 204 : 204];
  const file = files.get(key);
  if (!file) return missing("NoSuchKey");
  const [, start, end] = /bytes=(\d+)-(\d+)/.exec(ask.headers.range ?? "") ?? [];
  const part = start ? file.content.subarray(Number(start), Number(end) + 1) : file.content;
  return [start ? 206 : 200, part, { ...file.headers, "content-length": String(part.length) }];
}

/** A server that speaks as much S3 as is needed here, and keeps all in memory. */
export async function startS3(): Promise<{ endpoint: string; stop: () => void }> {
  const files = new Map<string, Kept>();
  const pieces = inPieces(files, new Map());
  const server = createServer(async (ask, answer) => {
    const url = new URL(ask.url!, "http://x");
    const key = decodeURIComponent(url.pathname.split("/").slice(2).join("/"));
    const content = plain(ask, await buffer(ask));
    const [status, body, headers] = !key
      ? [
          200,
          `<R>${[...files.keys()].map((k) => `<Contents><Key>${k}</Key></Contents>`).join("")}</R>`,
        ]
      : url.searchParams.has("uploads") || url.searchParams.has("uploadId")
        ? pieces(ask.method!, key, url.searchParams, content)
        : one(files, ask, key, content);
    answer.writeHead(status as number, headers as Record<string, string>);
    answer.end(ask.method === "HEAD" ? undefined : body);
  });
  await new Promise<void>((ready) => void server.listen(0, "127.0.0.1", ready));
  const { port } = server.address() as AddressInfo;
  return { endpoint: `http://127.0.0.1:${port}`, stop: () => void server.close() };
}
