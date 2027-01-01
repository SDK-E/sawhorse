import { action, storage, z } from "sawhorse";
import { recipe } from "../models/recipe.ts";

/** What the photo is called and how large it is. Nobody reads its content here. */
export const photoOf = action({
  name: "photo-of",
  description: "Says the name and the size of the photo of a recipe",
  effect: "read",
  roles: ["guest"],
  inputSchema: z.object({ recipe: z.string() }),
  execute: async (input) => {
    const { photo } = await recipe.get(input.recipe);
    if (!photo) return null;
    const { name, size } = await storage.get(photo);
    return { name, size };
  },
});
