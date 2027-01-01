import { field, model } from "sawhorse";

/** Everybody may read it, and so the paper in it. */
export const letter = model({
  name: "letter",
  read: "everybody",
  fields: { to: field.text(), paper: field.file() },
});
