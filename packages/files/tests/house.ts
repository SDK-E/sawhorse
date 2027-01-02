import { mkdtempSync, readdirSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { connect, createServer as createTcp, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import {
  action,
  createMachine,
  field,
  model,
  SawhorseError,
  type Action,
  type Machine,
  type Model,
} from "@sdk-e/sawhorse-core";
import { Upload } from "tus-js-client";
import { z } from "zod";
import { createFiles, type FilesOptions } from "../src/index.ts";

/** As the fields of core are: a link to a file. */
export const file = () => z.string().meta({ kind: "file", link: "stored-file" });
/** A tool that everybody may see, and a letter that only its owner may. */
export const models = [
  model({
    name: "tool",
    fields: { title: field.text(), photo: file().optional() },
    read: "everybody",
  }),
  model({ name: "own-letter", fields: { paper: file() } }),
  model({
    name: "album",
    fields: {
      pictures: field.list(file()),
      pages: field.list(z.object({ text: field.text(), picture: file().optional() })).optional(),
    },
    read: "everybody",
  }),
  model({
    name: "article",
    fields: {
      body: z.string().meta({ kind: "illustrated" }),
      notes: field.list(z.object({ said: z.string().meta({ kind: "formatted" }) })).optional(),
    },
    read: "everybody",
  }),
  model({ name: "folder", fields: { papers: field.list(file()) } }),
] as Model[];
export const [tool, letter, album, article, binder] = models as [Model, Model, Model, Model, Model];

export interface House {
  machine: Machine;
  files: ReturnType<typeof createFiles>;
  folder: string;
  url: string;
  /** Runs this as that person, and gives what came out. */
  run: (who: string | null, execute: Action["execute"]) => Promise<any>;
  tidy: () => Promise<void>;
  /** The contents that lie there. */
  contents: () => string[];
  close: () => Promise<void>;
}

/** The web server of the project. */
async function serve(files: House["files"], port: number): Promise<Server> {
  const server = createServer(async (ask, answer) => {
    const who = (ask.headers["x-who"] as string) ?? "guest:1";
    const hasBody = !["GET", "HEAD", "DELETE"].includes(ask.method!);
    const request = new Request(new URL(ask.url!, "http://localhost"), {
      method: ask.method!,
      headers: ask.headers as Record<string, string>,
      ...(hasBody && { body: Readable.toWeb(ask) as never, duplex: "half" }),
    } as RequestInit);
    const said = await files!
      .handler(request, { who })
      .catch((error: SawhorseError) => Response.json({ error }, { status: error.status ?? 500 }));
    answer.writeHead(said.status, Object.fromEntries(said.headers));
    if (said.body) await pipeline(Readable.fromWeb(said.body as never), answer).catch(() => {});
    else answer.end();
  });
  await new Promise<void>((ready) => void server.listen(port, "127.0.0.1", ready));
  return server;
}

/** A project with files, behind a web server. Who asks stands in the header `x-who`. */
export async function build(
  options: Partial<FilesOptions> = {},
  { database = "file:", works: doesWork = true, port = 0 } = {},
): Promise<House> {
  const works = new Map<string, Action>();
  let files: House["files"] | undefined;
  const machine = await createMachine({
    database,
    find: (name) => works.get(name) ?? files?.actions.find((one) => one.name === name),
  });
  const folder =
    typeof options.place === "string" ? options.place : mkdtempSync(join(tmpdir(), "files-"));
  files = createFiles({ machine, models: () => models, place: folder, ...options });
  await machine.apply([...models, ...files.models, ...files.actions]);
  await files.guard();
  if (doesWork) machine.work();
  let n = 0;
  const run: House["run"] = async (who, execute) => {
    const made = action({ name: `work-${++n}`, execute });
    works.set(made.name, made);
    const { output, trouble } = await machine.settled(
      (await machine.start(made, null, { who })).id,
    );
    if (trouble) throw new Error(trouble);
    return output;
  };
  const server = await serve(files, port);
  return {
    machine,
    files,
    folder,
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/files`,
    run,
    tidy: async () => {
      const job = files!.actions.find(({ name }) => name === "tidy-files")!;
      const { trouble } = await machine.settled((await machine.start(job, null, { who: null })).id);
      if (trouble) throw new Error(trouble);
    },
    contents: () => readdirSync(folder).filter((one) => !one.endsWith(".json")),
    close: async () => {
      server.closeAllConnections();
      server.close();
      await machine.close();
    },
  };
}

/** The smallest picture. */
export const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

export interface Sending {
  /** Goes on with this one. */
  uploadUrl?: string;
  /** In pieces, and only the first of them. */
  only?: number;
  /** Comes back when the line or the server was gone. */
  retry?: boolean;
  chunkSize?: number;
  onProgress?: (sent: number) => void;
}
/** Sends a file as a browser does, and gives its id. */
export const send = (
  endpoint: string,
  who: string,
  content: Buffer,
  metadata: object,
  { only, retry = false, ...more }: Sending = {},
): Promise<string> =>
  new Promise((done, failed) => {
    const finish = () => done(upload.url!.split("/").at(-1)!);
    const upload = new Upload(content, {
      endpoint,
      headers: { "x-who": who },
      metadata: metadata as Record<string, string>,
      retryDelays: retry
        ? Array.from({ length: 200 }, (_, n) => Math.min(n * 50, 300))
        : (null as never),
      onSuccess: finish,
      onError: failed,
      ...(only && { chunkSize: only, onChunkComplete: () => void upload.abort().then(finish) }),
      ...more,
    });
    upload.start();
  });

/** A bad line to that address: it breaks off each time so many bytes went over it. */
export async function badLine(url: string, bytes: number) {
  const [{ port, pathname }, line] = [new URL(url), { cuts: 0 }];
  const server = createTcp((near) => {
    const far = connect(Number(port), "127.0.0.1");
    let sent = 0;
    near.on("data", (piece) => {
      sent += piece.length;
      if (sent < bytes) return void far.write(piece);
      line.cuts++;
      far.destroy();
      near.destroy();
    });
    far.pipe(near);
    for (const one of [near, far]) one.on("error", () => {});
    near.on("close", () => far.destroy());
    far.on("close", () => near.destroy());
  });
  await new Promise<void>((ready) => void server.listen(0, "127.0.0.1", ready));
  const at = (server.address() as AddressInfo).port;
  return Object.assign(line, {
    url: `http://127.0.0.1:${at}${pathname}`,
    stop: () => server.close(),
  });
}
