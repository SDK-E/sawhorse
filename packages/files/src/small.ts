import { pipeline } from "node:stream/promises";
import { PICTURE, theStore, type StoredFile } from "./storage.ts";
import { WIDTHS } from "./widths.ts";

export const smallOf = (id: string, width: number): string => `${id}-${width}`;

/** Its library is loaded with the first picture. Where it isn't there for this computer, pictures are given as they came. */
const library = () =>
  import("sharp").then(
    ({ default: sharp }) => {
      sharp.cache(false);
      return sharp;
    },
    (error: Error) => {
      console.warn(`Pictures are given in the size they came in: ${error.message.split("\n")[0]}`);
      return undefined;
    },
  );
let loaded: ReturnType<typeof library> | undefined;

let before: Promise<unknown> = Promise.resolve();
/** One after the other: a large photo takes 50 MB while it is made small. */
function make(id: string, width: number): Promise<Uint8Array | undefined> {
  const next = before.then(async () => {
    const [sharp, store] = await Promise.all([(loaded ??= library()), theStore()]);
    if (!sharp) return undefined;
    const picture = sharp().autoOrient().resize({ width, withoutEnlargement: true });
    const content = await store.open(id);
    const made = picture.webp({ quality: 80 }).toBuffer();
    const [small] = await Promise.all([made, pipeline(content, picture)]);
    await store.keep(smallOf(id, width), small);
    return small;
  });
  before = next.catch(() => {});
  return next;
}

/** A picture at least this wide, turned the right way up and without what the camera wrote in it, such as the place. Undefined for what isn't one, or moves. */
export async function smaller({ id, type }: StoredFile, asked: string | null) {
  if (!asked || !PICTURE.test(type ?? "") || type === "image/gif") return undefined;
  const width = WIDTHS.find((one) => one >= Number(asked));
  if (!width) return undefined;
  const name = smallOf(id, width);
  const content = await ((await (await theStore()).find(name)) ??
    make(id, width).catch(() => undefined));
  return content && { name, content };
}
