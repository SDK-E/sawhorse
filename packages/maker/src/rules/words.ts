import { privateFiles, publicFiles } from "../public.ts";
import type { Rule } from "./index.ts";

/**
 * The framework may not know who is built with it, nor where. The words to look for come from the
 * machine's settings (FORBIDDEN_WORDS, with commas), since writing them here would already break the rule.
 */
export const words: Rule = {
  name: "words",
  askedBy: "architecture 1 (a part may never know a platform, or a product), and its public copy",
  find: (repository) => privateFiles(publicFiles(repository)),
};
