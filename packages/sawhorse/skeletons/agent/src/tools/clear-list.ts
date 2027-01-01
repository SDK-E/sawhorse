import { tool } from "sawhorse";
import { task } from "../models/task.ts";

export const clearList = tool({
  name: "clear-list",
  description: "Removes all tasks from the list",
  needsApproval: true, // the agent stops, and the person sees two buttons
  execute: async () => {
    const all = await task.list({ limit: Infinity });
    for (const { id } of all) await task.remove(id);
    return { removed: all.length };
  },
});
