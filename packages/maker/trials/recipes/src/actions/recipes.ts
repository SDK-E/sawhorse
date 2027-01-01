import { recipe } from "../models/recipe.ts";
export const { create: addRecipe, change: changeRecipe, remove: removeRecipe } = recipe.tools;
