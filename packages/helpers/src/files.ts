import { strToU8, unzipSync, zipSync } from "fflate";
import { formatBytes } from "./format.ts";

/**
 * A name that every computer takes for a file.
 * @example safeFileName("Offer 1/2: tea?.pdf") // "Offer 1-2 tea.pdf"
 */
export function safeFileName(name: string): string {
  const safe = name
    .slice(0, 1000)
    .normalize("NFC")
    .replace(/[/\\|]+/g, "-")
    // oxlint-disable-next-line no-control-regex -- those are what has to go
    .replace(/[<>:"?*\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, "")
    .replace(/\s+/g, " ")
    .replace(/^[. ]+|[. ]+$/g, "");
  const isTaken = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(safe); // Windows keeps these for itself
  const end = fileExtension(safe);
  const kept = safe.length > 200 ? `${safe.slice(0, 199 - end.length)}.${end}` : safe;
  return `${isTaken ? "_" : ""}${kept || "file"}`;
}

/**
 * What stands after the last dot, in small letters. What a file really is, its first bytes say: `storage` looks at those.
 * @example fileExtension("Photo.final.JPG") // "jpg"
 */
export const fileExtension = (name: string): string =>
  /[^.]\.([a-z0-9]{1,10})$/i.exec(name)?.[1]?.toLowerCase() ?? "";

type Content = string | Blob | ArrayBuffer | Uint8Array;
async function bytesOf(content: Content): Promise<Uint8Array> {
  if (typeof content === "string") return strToU8(content);
  if (content instanceof Uint8Array) return content;
  return new Uint8Array(content instanceof Blob ? await content.arrayBuffer() : content);
}

/**
 * Several files in one. A slash in a name makes a folder.
 * @example Object.keys(unzipFiles(await zipFiles({ "a/one.txt": "1", "two.txt": "2" }))) // ["a/one.txt", "two.txt"]
 */
export async function zipFiles(
  files: Readonly<Record<string, Content>>,
): Promise<Uint8Array<ArrayBuffer>> {
  const all = Object.entries(files).map(
    async ([name, content]) => [name, await bytesOf(content)] as const,
  );
  return zipSync(Object.fromEntries(await Promise.all(all)));
}

/** How much may come out of one. */
export interface UnzipOptions {
  /** All of it together, in bytes: 100 MB when left out. */
  most?: number;
}
/**
 * The files in a ZIP, by their names. One that would become larger than `most` is refused before it is opened, and so is a name that leads out of its folder.
 * @example Object.keys(unzipFiles(await zipFiles({ "two.txt": "2" }))) // ["two.txt"]
 */
export function unzipFiles(
  zip: Uint8Array,
  { most = 100_000_000 }: UnzipOptions = {},
): Record<string, Uint8Array<ArrayBuffer>> {
  let sum = 0;
  return unzipSync(zip, {
    filter: ({ name, originalSize }) => {
      if (/^[/\\]|^[a-z]:|(^|[/\\])\.\.([/\\]|$)/i.test(name))
        throw new Error(`"${name}" in this ZIP leads out of its folder.`);
      sum += originalSize;
      if (sum > most)
        throw new RangeError(`What is in this ZIP is more than ${formatBytes(most)}.`);
      return !name.endsWith("/");
    },
  });
}

/** How large a picture may be, and how it is written. */
export interface ResizeOptions {
  /** At most so many pixels wide. It is never made larger. */
  width?: number;
  height?: number;
  type?: "image/webp" | "image/jpeg" | "image/png";
  /** From 0 to 1. */
  quality?: number;
}
function canvasOf(picture: ImageBitmap, width: number, height: number) {
  const canvas = new OffscreenCanvas(
    Math.max(1, Math.round(width)),
    Math.max(1, Math.round(height)),
  );
  const pen = canvas.getContext("2d")!;
  pen.imageSmoothingQuality = "high";
  pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  return { canvas, pen };
}
/**
 * Makes a picture smaller in the browser, before it is sent: a photo of a phone goes from 6 MB to some hundred KB, and loses where it was taken. On the server `storage` gives each width by itself.
 * @example await resizeImage(photo, { width: 1600 })
 */
export async function resizeImage(
  picture: Blob,
  { width = 1600, height = Infinity, type = "image/webp", quality = 0.85 }: ResizeOptions = {},
): Promise<Blob> {
  const drawn = await createImageBitmap(picture);
  const scale = Math.min(1, width / drawn.width, height / drawn.height);
  const { canvas } = canvasOf(drawn, drawn.width * scale, drawn.height * scale);
  const made = await canvas.convertToBlob({ type, quality });
  // Safari writes no WebP, and gives a PNG in its place: good for a drawing, which may be see-through, and far too large for a photo.
  const isDrawing = type === "image/png" || picture.type === "image/png";
  return made.type === type || isDrawing
    ? made
    : canvas.convertToBlob({ type: "image/jpeg", quality });
}

/**
 * The color a picture has on the whole, in the browser: to stand in its place until it is there, or behind it.
 * @example await averageColor(photo)
 */
export async function averageColor(picture: Blob): Promise<string> {
  const { pen } = canvasOf(await createImageBitmap(picture), 1, 1);
  const [r = 0, g = 0, b = 0] = pen.getImageData(0, 0, 1, 1).data;
  return `#${[r, g, b].map((one) => one.toString(16).padStart(2, "0")).join("")}`;
}
