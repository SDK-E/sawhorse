import { field, model } from "sawhorse";

export const parcel = model({
  name: "parcel",
  description: "Something on its way to somebody",
  fields: {
    to: field.text().min(2).max(80),
    city: field.text().min(2).max(80),
    grams: field.number().int().min(1).max(30_000),
    state: field.choice("announced", "on its way", "delivered").default("announced"),
  },
  read: ["own", "role:courier"],
  write: ["own", "role:courier"],
});
