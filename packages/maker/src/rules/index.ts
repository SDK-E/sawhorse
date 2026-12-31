import type { Repository } from "../repository.ts";
import { door } from "./door.ts";
import { floors } from "./floors.ts";
import { guide } from "./guide.ts";
import { sameFiles } from "./kept-alike.ts";
import { oneCopy } from "./one-copy.ts";
import { scripts } from "./scripts.ts";
import { size } from "./size.ts";
import { words } from "./words.ts";

/** Something every repository of the framework must keep to, that no ready-made tool looks at. */
export interface Rule {
  name: string;
  /** The page of the plan that asked for it. Without one, it does not belong here. */
  askedBy: string;
  /** What is wrong and how to repair it, one sentence each. */
  find(repository: Repository): string[];
}

export const rules: Rule[] = [door, guide, floors, oneCopy, scripts, size, words, sameFiles];
