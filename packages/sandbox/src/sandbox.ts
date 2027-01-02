import { basename } from "node:path";
import { storage, tool, z, type Action } from "sawhorse";
import type { RoomLimits } from "./room.ts";
import { Rooms } from "./rooms.ts";

/** How large and how many the rooms are, and what the tool is called. */
export interface SandboxOptions extends RoomLimits {
  /** What the tool is called. Left out: `run-code`. */
  name?: string;
  /** How many rooms may be open at once in this program. More wait. Left out: 4. */
  rooms?: number;
}

const SAYS = `Runs a shell command in a closed room and gives what it prints. For calculating, and for reading, changing and making files. There are bash with its usual programs (awk, sed, grep, jq, sort, sqlite3), \`python3\` with its standard library and nothing else, and \`js-exec file.js\` for JavaScript. There is no network, and nothing can be installed. You work in /work, and what you write there stays until your answer is done. When \`isNew\` is true the room was empty before this command. To use a file somebody sent, name its id in \`files\`: it then lies in /work under its name. What a person should get, name in \`keep\`: you get its id and its address. Print only what you need to read.`;

/** A tool with which an agent runs Python, JavaScript and shell commands, in a room that nothing leaves. */
export function sandbox({ name = "run-code", rooms = 4, ...limits }: SandboxOptions = {}): Action {
  const open = new Rooms(rooms, limits);
  return tool({
    name,
    description: SAYS,
    // A file is a stranger's words, and so is what was made of it.
    untrusted: true,
    inputSchema: z.object({
      command: z
        .string()
        .min(1)
        .describe("What to run, as in a file for bash. It may have many lines."),
      files: z.array(z.string()).max(20).default([]).describe("Ids of files to bring in"),
      keep: z.array(z.string()).max(20).default([]).describe("Names of files to keep for people"),
    }),
    execute: async ({ command, files: ids, keep }, { id, parent, read, signal }) => {
      const files = await read(() => broughtBy(ids));
      const { isNew, ...given } = await open.in(parent ?? id, async (room, wasClosed) => ({
        isNew: wasClosed,
        ...(await room.run({ command, files, keep }, signal)),
      }));
      const kept: { name: string; id: string; address: string }[] = [];
      for (const [called, content] of Object.entries(given.files)) {
        const file = await storage.put(called, Uint8Array.from(content));
        kept.push({ name: called, id: file.id, address: `/api/files/${file.id}` });
      }
      return { ...given, isNew, files: kept };
    },
  });
}

/** Only files this person may have. */
async function broughtBy(ids: readonly string[]): Promise<Record<string, Uint8Array>> {
  const files: Record<string, Uint8Array> = {};
  for (const id of ids) {
    const { name, content } = await storage.get(id);
    files[basename(name)] = await content.bytes();
  }
  return files;
}
