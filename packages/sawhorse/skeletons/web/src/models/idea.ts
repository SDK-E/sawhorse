import { field, model } from "sawhorse";

export const idea = model({
  name: "idea",
  description: "Something somebody would like to have",
  fields: {
    title: field.text().min(3).max(80),
    why: field.longText().max(1000).optional(),
    state: field.choice("open", "planned", "done").default("open"),
  },
  read: "everybody",
  write: ["own", "role:keeper"],
});
