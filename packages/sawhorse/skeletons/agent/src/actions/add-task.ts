import { action } from "sawhorse";
import { task } from "../models/task.ts";

/** An action: a page can do it, another program can, and an agent too. */
export const addTask = action({
  name: "add-task",
  description: "Puts a task on the list",
  inputSchema: task.pick("title"),
  execute: task.create,
});
