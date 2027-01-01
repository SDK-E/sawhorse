import { action, storage } from "sawhorse";
import { letter } from "../models/letter.ts";

export const post = action({
  name: "post",
  execute: async () => {
    const { id } = await storage.put("letter.txt", "See you on Sunday.");
    return letter.create({ to: "Ana", says: "See you on Sunday.", paper: id });
  },
});
