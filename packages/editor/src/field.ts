import { join } from "node:path";
import { z, type AddOn } from "sawhorse";

/** Text with headings, lists and links, for a model or an action: `about: formatted()`. It is kept as Markdown, so agents and other programs read and write it as it is. */
export const formatted = ({ max = 20_000 }: { max?: number } = {}): z.ZodString =>
  z.string().max(max).meta({ kind: "formatted" });

/** Forms get an editor for every field that is `formatted()`. */
export const editor = (): AddOn => ({
  name: "editor",
  react: "@sdk-e/sawhorse-editor/react",
  words: join(import.meta.dirname, "../words"),
  begin: () => ({}),
});
