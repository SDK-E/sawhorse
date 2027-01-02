import { formatted } from "@sdk-e/sawhorse-editor";
import { field, model } from "sawhorse";
export const recipe = model({
  name: "recipe",
  read: ["role:editor", "when:published"],
  write: "role:editor",
  search: ["title", "body"],
  unique: ["slug"],
  fields: {
    title: field.text(),
    slug: field.text(),
    body: formatted({ pictures: true }),
    tags: field.list(field.text()).default([]),
    minutes: field.number(),
    photo: field.image().optional(),
    published: field.boolean(),
  },
});
