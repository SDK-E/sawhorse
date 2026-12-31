import { join } from "node:path";
import { isOurs } from "../identity.ts";
import { Repository } from "../repository.ts";
import type { Rule } from "./index.ts";

export const floors: Rule = {
  name: "floors",
  askedBy: "architecture 1 (a part leans on parts of lower floors only)",
  find(repository) {
    const { dependencies, devDependencies, peerDependencies } = repository.manifest;
    return Object.keys({ ...dependencies, ...devDependencies, ...peerDependencies })
      .filter(isOurs)
      .filter((name) => repository.has(`node_modules/${name}/package.json`))
      .map((name) => new Repository(join(repository.folder, "node_modules", name)))
      .filter((below) => below.floor >= repository.floor)
      .map(
        (below) =>
          `${repository.part} (floor ${repository.floor}) may not lean on ${below.part} (floor ${below.floor}).`,
      );
  },
};
