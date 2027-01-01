import { person } from "sawhorse/test";
import { recipe } from "./models/recipe.ts";
export default async () => {
  const ed = await person("editor@example.com");
  await ed.run(() =>
    recipe.create({
      title: "Lentil soup & bread",
      slug: "lentil-soup",
      body: "## Cook\n\n**Boil** it.",
      tags: ["soup"],
      minutes: 30,
      published: true,
    }),
  );
};
