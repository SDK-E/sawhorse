import { AsyncLocalStorage } from "node:async_hooks";
import { Readable } from "node:stream";
import { buffer } from "node:stream/consumers";
import { SawhorseError, type Action, type Asker, type Machine } from "@sdk-e/sawhorse-core";
import type { Now } from "@sdk-e/sawhorse-core/part";
import type { Upload } from "@tus/server";
import { z } from "zod";
import { now } from "./begin.ts";
import { lockerOf } from "./lock.ts";
import { HEAD, PICTURE, storedFile, theStore, typeOf } from "./storage.ts";
import { webOf } from "./store.ts";

/** All of it is here: its bytes say what it is. Gives the type. */
export const arrived: Action = {
  kind: "upload",
  name: "finish-upload",
  inputSchema: z.object({ id: z.string(), claimed: z.string().optional() }),
  async execute({ id, claimed }) {
    const { size } = await storedFile.get(id);
    const head = size > 0 ? await buffer(await (await theStore()).open(id, HEAD)) : Buffer.alloc(0);
    return (await storedFile.change(id, { type: await typeOf(head, claimed) })).type;
  },
};

/** The protocol lets one say it later. Then nobody could say no in time. */
function sizeIn(headers: Headers): number {
  const size = headers.get("upload-length");
  if (size) return Number(size);
  throw new SawhorseError("invalid_input", "Say first how big the file is.");
}

/** A line that breaks only ends what is sent, so all that came over it is kept. */
async function* cameOf(body: ReadableStream<Uint8Array>) {
  try {
    yield* body;
  } catch {}
}

/** What it gave, or what it refused with. */
async function ran(machine: Machine, what: Action, input: object, by: Asker): Promise<string> {
  const { id } = await machine.start(what, input, by);
  const { output, trouble } = await machine.settled(id);
  if (!trouble) return output as string;
  throw new SawhorseError("files.upload", trouble, { status: 500, ...(output as object) });
}

/** Uploads that go on after a lost connection, by the open protocol tus. */
export function uploadsOf(machine: Machine, begin: Action, maxSize: Now<number>) {
  const asking = new AsyncLocalStorage<Asker>();
  const run = (what: Action, input: object) => ran(machine, what, input, asking.getStore()!);
  const finish = async ({ id, metadata }: Upload): Promise<object> => {
    const type = await run(arrived, { id, claimed: metadata?.["filetype"] ?? "" });
    if (!metadata?.["picture"] || PICTURE.test(type)) return {};
    throw new SawhorseError("invalid_input", "This is not a picture.");
  };
  /** Only its owner goes on with one. Whoever didn't hear that all has arrived asks again. */
  const goOn = async (request: Request, id: string): Promise<void> => {
    if (request.method === "POST") return;
    const { who } = asking.getStore()!;
    const file = await machine.read({ who }, () => storedFile.get(id));
    if (file.owner !== who) throw new SawhorseError("not_found", "There is no such upload.");
    if (request.method !== "HEAD" || file.type) return;
    const upload = await (await theStore()).getUpload(id);
    if (upload.offset === file.size) await finish(upload);
  };
  const make = async () =>
    new (await import("@tus/server")).Server({
      path: "/api/files",
      relativeLocation: true,
      datastore: await theStore(),
      maxSize: () => now(maxSize),
      locker: lockerOf(machine),
      disableTerminationForFinishedUploads: true,
      namingFunction: ({ headers }, { filename: name = "file" } = {}) =>
        run(begin, { name, size: sizeIn(headers) }),
      onIncomingRequest: goOn,
      onUploadFinish: (_, upload) => finish(upload),
      onResponseError(_, error) {
        if ("status_code" in error) return undefined;
        if (SawhorseError.is(error)) return { status_code: error.status, body: error.message };
        console.error(error);
        return { status_code: 500, body: "Something went wrong. The server's output says what." };
      },
    });
  let server: ReturnType<typeof make> | undefined;
  return async (request: Request, by: Asker): Promise<Response> => {
    const tus = await (server ??= make());
    const body = request.body && webOf(Readable.from(cameOf(request.body)));
    const asked = body ? new Request(request, { body, duplex: "half" } as RequestInit) : request;
    return asking.run(by, () => tus.handleWeb(asked as never));
  };
}
