import { join } from "node:path";
import type { AddOn } from "sawhorse";

/** Brings the sentences of `<QrReader>` in other languages. The codes themselves need nothing. */
export const qrCodes = (): AddOn => ({
  name: "qr-codes",
  words: join(import.meta.dirname, "../words"),
  begin: () => ({}),
});
