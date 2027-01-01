import { createHash } from "node:crypto";
import { createWriteStream, existsSync } from "node:fs";
import { mkdir, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";

/** Where a model comes from, and what each of its files has to be. */
export interface Source {
  name: string;
  from: string;
  files: Readonly<Record<string, { path: string; sha256: string }>>;
}

/** The one that is used: small, for more than a hundred languages, free for everybody (MIT). */
export const BEKKO: Source = {
  name: "bekko-embedding-v1-a8m",
  from: "https://huggingface.co/hotchpotch/bekko-embedding-v1-a8m/resolve/c721113d59a1d91b447450324f51c4b3332c924a",
  files: {
    "model.onnx": {
      path: "onnx/model.onnx",
      sha256: "96d8cc6199e96357b21b2fb12f6d7ffd2d4abc7b182fe94b5468fbd6dc819af7",
    },
    "tokenizer.json": {
      path: "tokenizer.json",
      sha256: "8bd47075711f75a143d1b78e01a41cc65c1c591b00d3cfeffc23db07adce1392",
    },
    "tokenizer_config.json": {
      path: "tokenizer_config.json",
      sha256: "2ee40d1066ac855e1ea38ac422dbe1f3ddf84c9d415e79272adce569668f3de4",
    },
  },
};

/** Fetches what isn't there yet and gives the folder. A file only gets its name once it is whole and the right one. */
export async function bring({ name, from, files }: Source, top: string): Promise<string> {
  const folder = join(top, name);
  await mkdir(folder, { recursive: true });
  const missing = Object.entries(files).filter(([file]) => !existsSync(join(folder, file)));
  if (missing.length > 0) console.info(`Fetching the model ${name} into ${folder}, once.`);
  await Promise.all(
    missing.map(async ([file, { path, sha256 }]) => {
      const answer = await fetch(`${from}/${path}`);
      if (!answer.ok || !answer.body) throw new Error(`${from}/${path} gives ${answer.status}.`);
      const hash = createHash("sha256");
      const part = join(folder, `${file}.${process.pid}`);
      const counted = async function* (pieces: AsyncIterable<Uint8Array>) {
        for await (const piece of pieces) {
          hash.update(piece);
          yield piece;
        }
      };
      try {
        await pipeline(answer.body, counted, createWriteStream(part));
        if (hash.digest("hex") !== sha256) throw new Error(`${from}/${path} isn't what it was.`);
        await rename(part, join(folder, file));
      } finally {
        await rm(part, { force: true });
      }
    }),
  );
  return folder;
}
