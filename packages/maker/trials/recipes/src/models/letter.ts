import { formatted } from "@sdk-e/sawhorse-editor";
import { field, model } from "sawhorse";

export const letter = model({
  name: "letter",
  description: "What somebody wrote to us",
  fields: {
    name: field.text().min(2).max(80),
    email: field.text().email(),
    message: formatted({ max: 4000 }).min(10),
  },
  read: "role:editor", // never on a page for others
});
