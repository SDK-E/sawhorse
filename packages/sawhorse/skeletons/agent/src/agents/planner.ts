import { agent } from "sawhorse";
import { addTask } from "../actions/add-task.ts";
import { finishTask } from "../actions/finish-task.ts";
import { task } from "../models/task.ts";
import { clearList } from "../tools/clear-list.ts";

export const planner = agent({
  name: "planner",
  description: "Keeps your list with you",
  instructions: `You help one person to keep a list of tasks. Be brief and friendly.
Split what they tell you into tasks that can be done in one go, and put each on the list.
Look at the list before you change something on it.`,
  // It sees what its person may see, and nothing else.
  tools: { addTask, finishTask, clearList, seeTasks: task.tools.list },
  suggestions: ['Add the task "Call the baker"', "See my tasks", "Clear the list"],
});
