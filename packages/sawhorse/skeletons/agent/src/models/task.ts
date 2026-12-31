import { field, model } from "sawhorse";

export const task = model({
  name: "task",
  description: "Something to do",
  fields: { title: field.text().min(2).max(120), done: field.boolean() },
  // Nothing said about who may: it is only for whoever made it.
});
