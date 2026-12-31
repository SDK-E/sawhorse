import { listener } from "sawhorse";
import { myModel } from "../models/my-model.ts";

export const myThing = listener({
  name: "my-thing",
  on: myModel.created(),
  execute: ({ record, by }) => ({ id: record.id, by }),
});
