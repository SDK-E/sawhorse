import { person } from "sawhorse/test";
import { task } from "./models/task.ts";

/** What `pnpm sawhorse seed` puts into the data you build with. It never runs where people are. */
export default async () => {
  const ana = await person("ana@home.example"); // sign in with this address to see them
  await ana.run(async () => {
    await task.create({ title: "Water the plants" });
    await task.create({ title: "Call the baker" });
    await task.create({ title: "Return the drill", done: true });
  });
};
