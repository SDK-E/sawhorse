import { action, z } from "sawhorse";
import { entry } from "../models/entry.ts";

export const fill = action({
  name: "fill",
  description: "Makes many entries at once",
  inputSchema: z.object({ from: z.number(), to: z.number() }),
  execute: async ({ from, to }) => {
    for (let n = from; n <= to; n++) await entry.create({ n });
    return (await entry.list()).length;
  },
});
