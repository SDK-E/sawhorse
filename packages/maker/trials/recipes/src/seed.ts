import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { storage } from "sawhorse";
import { person } from "sawhorse/test";
import { recipe } from "./models/recipe.ts";
import { shopping } from "./models/shopping.ts";
export default async () => {
  const ed = await person("editor@example.com");
  const soup = await readFile(join(import.meta.dirname, "soup.jpg"));
  const make = async (title: string, slug: string) => {
    const photo = await storage.put(`${slug}.jpg`, soup);
    await recipe.create({
      title,
      slug,
      photo: photo.id,
      body: "## Cook\n\n**Boil** it.",
      tags: ["soup"],
      minutes: 30,
      published: true,
    });
  };
  await ed.run(async () => {
    await shopping.create({ items: "- [ ] lentils\n- [x] bread" });
    await make("Lentil soup & bread", "lentil-soup");
    for (let n = 1; n <= 20; n += 1) await make(`Soup of day ${n}`, `soup-${n}`);
  });
};
