import { field, model } from "sawhorse";

/** Where somebody stands and hands out water. */
export const post = model({
  name: "post",
  read: "everybody",
  fields: { name: field.text(), at: field.position() },
});
