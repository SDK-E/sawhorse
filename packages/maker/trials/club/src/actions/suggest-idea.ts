import { action } from "sawhorse";
import { idea } from "../models/idea.ts";

export const suggestIdea = action({
  name: "suggest-idea",
  description: "Puts an idea on the list",
  roles: ["user"], // whoever signed in
  limit: "20 per hour",
  inputSchema: idea.pick("title", "why"),
  execute: idea.create,
});
