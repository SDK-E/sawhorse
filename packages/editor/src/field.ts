import { join } from "node:path";
import { z, type AddOn } from "sawhorse";
import { sharing } from "./sharing.ts";

export interface FormattedOptions {
  /** How many letters it may have. */
  max?: number;
  /** People may put pictures of theirs into it. Whoever may read the record may see them. */
  pictures?: boolean;
}
/** Text with headings, lists and links, for a model or an action: `about: formatted()`. It is kept as Markdown, so agents and other programs read and write it as it is. */
export const formatted = ({ max = 20_000, pictures = false }: FormattedOptions = {}): z.ZodString =>
  z
    .string()
    .max(max)
    .meta({ kind: pictures ? "illustrated" : "formatted" });

/** Forms get an editor for every field that is `formatted()`, and with `<Together>` several people write in one text. */
export const editor = (): AddOn => ({
  name: "editor",
  react: "@sdk-e/sawhorse-editor/react",
  words: join(import.meta.dirname, "../words"),
  begin: sharing,
});
