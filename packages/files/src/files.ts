import type { Action, Asker, Machine, Model } from "@sdk-e/sawhorse-core";
import type { Now } from "@sdk-e/sawhorse-core/part";
import { beginOf } from "./begin.ts";
import { give } from "./give.ts";
import { guard, tidyOf } from "./keep.ts";
import { keepIn, storedFile } from "./storage.ts";
import type { Place } from "./store.ts";
import { arrived, uploadsOf } from "./uploads.ts";

/** Where the files of a project lie, and how much one person may send. */
export interface FilesOptions {
  machine: Machine;
  /** All models of the project. Asked each time, so they may change while the program runs. */
  models: () => readonly Pick<Model, "name" | "fields">[];
  /** A folder, or a bucket. With nothing here, the first file says that it is missing. */
  place: Place;
  /** The biggest upload, in bytes. Left out: 100 MB. A function is asked each time, as with the two below. */
  maxSize?: Now<number>;
  /** How much one person may keep in all, in bytes. Left out, or undefined: as much as they like. */
  maxPerPerson?: Now<number | undefined>;
  /** How many uploads one person may begin. Left out: `"200 per hour"`. */
  limit?: Now<NonNullable<Action["limit"]>>;
}

/** Takes files, keeps them, and gives them to whoever may have them. */
export function createFiles(options: FilesOptions) {
  const { machine, models, place, maxPerPerson } = options;
  const { maxSize = 100 * 1024 ** 2, limit = "200 per hour" } = options;
  keepIn(place);
  const begin = beginOf({ limit, maxSize, maxPerPerson });
  const take = uploadsOf(machine, begin, maxSize);
  return {
    /** For `machine.apply`. */
    models: [storedFile] as Model[],
    /** For `machine.apply`, and for the machine's `find`. */
    actions: [begin, arrived, tidyOf(machine, models)] as Action[],
    /** After each `machine.apply`: says who may have which file. */
    guard: (): Promise<void> => guard(machine, models()),
    /** Answers all below `/api/files`, for whoever asks. */
    handler: (request: Request, by: Asker): Promise<Response> =>
      request.headers.has("tus-resumable") ? take(request, by) : give(machine, request, by),
  };
}
