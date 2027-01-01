import encodeQR from "qr";

/** As the standard wants it: four squares of white around it, or some cameras don't find it. A fifth of it may be dirty or covered. */
const DRAWN = { border: 4, ecc: "quartile" } as const;

/** A code as the text of an SVG, for a file, a letter or a print. Up to about 1,600 letters; an address is read fastest when it is short. */
export const qrCode = (value: string): string => {
  const drawn = encodeQR(value, "svg", DRAWN);
  // It has no ground of its own, and black on a dark page is found by no camera.
  return drawn.replace(/(<svg[^>]*>)/, '$1<rect width="100%" height="100%" fill="#fff"/>');
};
