import { formatted } from "@sdk-e/sawhorse-editor";
import { model } from "sawhorse";

/** One list for everybody in the kitchen: whoever comes by writes in it. */
export const shopping = model({
  name: "shopping",
  fields: { items: formatted() },
  read: "everybody",
  write: "everybody",
});
