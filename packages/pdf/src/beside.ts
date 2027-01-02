import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join, normalize } from "node:path";
import { SawhorseError, storage } from "sawhorse";

/** Inter, for all languages written in Latin, Greek or Cyrillic letters. */
const INTER = [
  "latin",
  "latin-ext",
  "vietnamese",
  "greek",
  "greek-ext",
  "cyrillic",
  "cyrillic-ext",
];
const { resolve } = createRequire(import.meta.url);
let inter: Promise<Uint8Array[]> | undefined;
/** The letters a paper always has. Read once. */
export const ourFonts = (): Promise<Uint8Array[]> =>
  (inter ??= Promise.all(
    INTER.flatMap((part) => ["normal", "italic"].map((style) => `${part}-wght-${style}`)).map(
      (one) => readFile(resolve(`@fontsource-variable/inter/files/inter-${one}.woff2`)),
    ),
  ));

/** What lies in the folder `public` of the project, by its address: `/logo.svg`. */
export async function publicFile(address: string): Promise<Uint8Array> {
  const path = normalize(decodeURIComponent(address.split(/[?#]/)[0]!));
  // A project that was built has its folder beside the server.
  const file = ["public", "dist/public"].map((one) => join(one, path)).find(existsSync);
  if (file && !path.includes("..")) return readFile(file);
  throw new SawhorseError("not_found", `There is no ${address} in the folder public.`);
}

const KEPT = /^\/api\/files\/([\w-]+)/;
/** The bytes of a picture: one that belongs to a record, for who may see it, or one of the project. */
async function picture(src: string): Promise<Uint8Array> {
  const id = KEPT.exec(src)?.[1];
  if (!id) return publicFile(src);
  const { content } = await storage.get(id);
  return content.bytes();
}

const SRC = /<img\b[^>]*?\ssrc="([^"]*)"/g;
/** All pictures in this HTML. One from elsewhere is refused: it would ask an address that somebody else chose. */
export const picturesIn = (html: string): Promise<{ src: string; data: Uint8Array }[]> => {
  const all = [...html.matchAll(SRC)].map(([, src]) => src!.replaceAll("&amp;", "&"));
  const ours = [...new Set(all)].filter((src) => !src.startsWith("data:"));
  return Promise.all(
    ours.map(async (src) => {
      if (/^\/(?!\/)/.test(src)) return { src, data: await picture(src) };
      throw new SawhorseError(
        "invalid_input",
        `A paper takes only pictures of its own project, not ${src}.`,
      );
    }),
  );
};
