import { field, model } from "sawhorse";

export const myThing = model({
  name: "my-thing",
  description: "What one of these is",
  fields: { title: field.text(), done: field.boolean() },
});
