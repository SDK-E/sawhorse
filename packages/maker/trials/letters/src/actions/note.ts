import { action, storage, z } from "sawhorse";
import { note } from "../models/note.ts";

export const keep = action({
  name: "keep",
  execute: async () => {
    const { id } = await storage.put("note.txt", "Only for me.");
    return note.create({ text: "Only for me.", paper: id });
  },
});

export const correct = action({
  name: "correct",
  input: { id: z.string(), text: z.string() },
  execute: ({ id, text }) => note.change(id, { text }),
});
