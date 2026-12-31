import { SawhorseError, sql, type Action } from "@sdk-e/sawhorse-core";
import { make, type Now } from "@sdk-e/sawhorse-core/part";
import type { FilesOptions } from "./files.ts";
import { storedFile } from "./storage.ts";

export const now = <T>(value: Now<T>): T =>
  typeof value === "function" ? (value as () => T)() : value;
/** 5 MB, 1.5 GB: rounded down, so nobody is promised more than there is. */
const inWords = (bytes: number): string => {
  const step = Math.min(3, Math.floor(Math.log2(Math.max(1, bytes)) / 10));
  return `${Math.floor((bytes / 1024 ** step) * 10) / 10} ${["bytes", "kB", "MB", "GB"][step]}`;
};

/** Whether this person may keep so much more. Two uploads that begin together wait for each other here. */
async function checkRoom(size: number, most: number): Promise<void> {
  await sql(
    "select pg_advisory_xact_lock(hashtextextended('files/' || current_setting('app.who'), 0))",
  );
  const [has] = await sql<{ size: number }>(
    "select coalesce(sum(size), 0)::float8 as size from stored_file where owner = current_setting('app.who')",
  );
  const left = Math.max(0, most - has!.size);
  if (size <= left) return;
  const words = `There is no room for this file. You may keep ${inWords(most)} in all, and ${inWords(left)} are left.`;
  throw new SawhorseError("limit_reached", words);
}

/** Only an upload begins this one and the next: no page, and no agent. */
export const beginOf = (
  limits: Required<Pick<FilesOptions, "limit" | "maxSize">> & Pick<FilesOptions, "maxPerPerson">,
): Action =>
  make("upload", {
    name: "begin-upload",
    limit: limits.limit,
    inputSchema: storedFile.pick("name", "size"),
    async execute(file: { name: string; size: number }) {
      const [size, all] = [now(limits.maxSize), now(limits.maxPerPerson)];
      if (file.size > size)
        throw new SawhorseError(
          "invalid_input",
          `This file is too big. One may have ${inWords(size)}.`,
          { status: 413 },
        );
      if (all !== undefined) await checkRoom(file.size, all);
      return (await storedFile.create(file)).id;
    },
  });
