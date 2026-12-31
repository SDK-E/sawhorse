import { action, z } from "sawhorse";
import { task } from "../models/task.ts";

export const finishTask = action({
  name: "finish-task",
  description: "Marks a task as done, or as not done yet",
  inputSchema: z.object({ id: z.string(), done: z.boolean().default(true) }),
  execute: ({ id, done }) => task.change(id, { done }),
});
