import { DOOR, describe, readDoor } from "../door.ts";
import { wrongKinds } from "../kinds.ts";
import type { Rule } from "./index.ts";

/** The door is a list, one line each. So two builders can add to it at once without meeting. */
export const door: Rule = {
  name: "door",
  askedBy:
    "SHAPE 8 (a piece enters when two projects that have nothing to do with each other need it)",
  find: (repository) =>
    readDoor(repository).flatMap(({ number, names, file, kinds }) =>
      names.length === 0
        ? [
            `${DOOR}:${number} must read: export { name } from "./file.ts"; // for: online shop, habit tracker`,
          ]
        : [
            ...wrongFor(kinds).map((wrong) => `${DOOR}:${number} ${wrong}`),
            ...names
              .filter((name) => !describe(repository, file, name))
              .map(
                (name) =>
                  `${file}: say in one sentence, in /** */ right above it, what ${name} is for.`,
              ),
          ],
    ),
};

/** Nothing for a line of the older form, until the last part has left it. */
const wrongFor = (kinds: string | undefined): string[] =>
  kinds === undefined ? [] : [wrongKinds(kinds)].filter((wrong) => wrong !== undefined);
