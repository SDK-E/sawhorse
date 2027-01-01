import { field, model } from "sawhorse";

/** Only whoever wrote it may read it, and so the paper in it. */
export const note = model({
  name: "note",
  fields: { text: field.text(), paper: field.file() },
});
