import { field, model } from "sawhorse";

export const race = model({
  name: "race",
  read: "everybody",
  fields: { words: field.text(), starts: field.time().optional() },
});
export const runner = model({
  name: "runner",
  read: "everybody",
  write: "own",
  unique: [["race", "owner"]],
  fields: { race: field.link(race), name: field.text(), typed: field.number().default(0) },
});
