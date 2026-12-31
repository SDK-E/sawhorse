import { field, model } from "sawhorse";
import { idea } from "./idea.ts";

export const vote = model({
  name: "vote",
  description: "One person who wants an idea",
  fields: { idea: field.link(idea) },
  read: "everybody",
  unique: [["idea", "owner"]], // one for each person, however fast they press
});
