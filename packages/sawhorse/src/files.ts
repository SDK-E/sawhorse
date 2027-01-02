import { join } from "node:path";
import { useFiles } from "@sdk-e/sawhorse-agents";
import type { Model } from "@sdk-e/sawhorse-core";
import { modelsOf } from "@sdk-e/sawhorse-core/http";
import { createFiles, storage, type FilesOptions } from "@sdk-e/sawhorse-files";
import type { AddOn } from "./add-ons.ts";
import type { Config } from "./config.ts";
import type { Thing } from "./find.ts";

/** Where files are kept once it is live, the biggest one, and how many and how much a person may send. */
export type FilesConfig = Partial<
  Pick<FilesOptions, "place" | "maxSize" | "maxPerPerson" | "limit">
>;

/** What the key of a program has to be for, to send a file or to read one. */
const forKeys = ({ headers }: Request): string =>
  headers.has("tus-resumable") ? "begin-upload" : "list-stored-file";

/** Files are part of every project. They are added the way an add-on is. */
export const storageOf = (root: string, { files = {} }: Config): AddOn => ({
  name: "files",
  maxSize: Infinity, // an upload counts its own bytes
  begin({ machine, show, things }) {
    useFiles(storage.get);
    const { models, actions, guard, handler } = createFiles({
      machine,
      models: () => modelsOf(things()),
      ...files,
      place: show ? join(root, ".sawhorse/files") : files.place,
    });
    return {
      things: [...models, ...actions],
      answer: async (request, whoAsks) => handler(request, await whoAsks(forKeys(request))),
      ready: guard,
    };
  },
});

/** A model with files needs a place for them. */
export function missingForFiles(things: Thing[], { files }: Config): string[] {
  const one = things.find(({ made }) =>
    (made as Partial<Model>).fields?.some(({ type }) => /^(file|image|illustrated)$/.test(type)),
  );
  if (!one || files?.place) return [];
  return [
    `The files of the model "${one.name}" have no place yet. Put files: { place } in sawhorse.config.ts: sawhorse docs files.`,
  ];
}
