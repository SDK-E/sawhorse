import { action, z } from "sawhorse";
import { idea } from "../models/idea.ts";

export const decide = action({
  name: "decide",
  description: "Says what becomes of an idea",
  roles: ["keeper"],
  inputSchema: idea.pick("state").extend({ id: z.string() }),
  execute: ({ id, state }) => idea.change(id, { state }),
});
