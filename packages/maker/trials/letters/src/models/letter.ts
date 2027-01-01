import { field, model } from "sawhorse";

/** Everybody may read it, and so the paper in it. */
export const letter = model({
  name: "letter",
  read: "everybody",
  search: true,
  fields: { to: field.text(), says: field.longText(), paper: field.file() },
});
