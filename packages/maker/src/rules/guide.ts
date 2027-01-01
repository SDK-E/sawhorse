import { fullGuide } from "../door.ts";
import type { Rule } from "./index.ts";

const TOKENS = 800;
const CHARACTERS_PER_TOKEN = 3.5;

export const guide: Rule = {
  name: "guide",
  askedBy: "architecture 6 (one guide of at most 800 tokens, inside the package)",
  find(repository) {
    if (!repository.has("GUIDE.md")) return ["GUIDE.md is missing. It says how to use this part."];
    const own = repository.manifest.maker?.list;
    if (own && !repository.has(own))
      return [`${own} is missing. maker.list in package.json names it.`];
    const tokens = Math.ceil(fullGuide(repository).length / CHARACTERS_PER_TOKEN);
    return tokens > TOKENS
      ? [
          `GUIDE.md and the list of the door are about ${tokens} tokens long, ${TOKENS} at most. Shorten it.`,
        ]
      : [];
  },
};
