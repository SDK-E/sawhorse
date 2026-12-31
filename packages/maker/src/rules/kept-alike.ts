import { hasHome } from "../identity.ts";
import type { Repository } from "../repository.ts";
import { skeleton } from "../skeleton.ts";
import type { Rule } from "./index.ts";

/** The files that are the same in every repository. Maker brings its own tsconfig.json: it is the first. */
export function keptAlike(repository: Repository): Map<string, string> {
  const files = skeleton("alike", {
    part: repository.part,
    floor: repository.floor,
    says: "",
    maker: "",
  });
  if (repository.part === "maker") files.delete("tsconfig.json");
  return files;
}

export const sameFiles: Rule = {
  name: "kept alike",
  askedBy: "architecture 2 (35 repositories, made and kept alike by Maker)",
  // The public copy leaves out what only the machine at home needs.
  find: (repository) =>
    [...(hasHome ? keptAlike(repository) : [])]
      .filter(([file, text]) => !repository.has(file) || repository.read(file) !== text)
      .map(([file]) => `${file} is not as Maker has it. Run maker alike, or change it in Maker.`),
};
