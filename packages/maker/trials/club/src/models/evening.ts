import { field, model } from "sawhorse";

/** When the club meets. */
export const evening = model({
  name: "evening",
  read: "everybody",
  write: "role:keeper",
  fields: {
    title: field.text(),
    place: field.text(),
    starts: field.time(),
    ends: field.time().optional(),
    off: field.boolean(),
  },
});
