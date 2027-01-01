import { join } from "node:path";
import type { AddOn } from "sawhorse";

/** The words of the charts in other languages. The charts themselves are in `@sdk-e/sawhorse-charts/react`. */
export const charts = (): AddOn => ({
  name: "charts",
  words: join(import.meta.dirname, "../words"),
  begin: () => ({}),
});
