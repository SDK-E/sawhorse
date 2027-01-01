import { person } from "sawhorse/test";
import { team, contact } from "./models/contact.ts";
import { entry } from "./models/entry.ts";
import { idea } from "./models/idea.ts";
import { vote } from "./models/vote.ts";

const TITLES = [
  "A longer table",
  "Coffee on Sundays",
  "A shelf to swap books",
  "Lights by the door",
];

/** What `pnpm sawhorse seed` puts into the data you build with. It never runs where people are. */
export default async () => {
  const ana = await person("ana@club.example");
  const bo = await person("bo@club.example");
  await person("kim@club.example", "keeper"); // sign in with this address to decide
  const ideas = await ana.run(() => Promise.all(TITLES.map((title) => idea.create({ title }))));
  for (const who of [ana, bo]) await who.run(() => vote.create({ idea: ideas[0]!.id }));
  await ana.run(async () => {
    const { id } = await team.create({ name: "Rowers" });
    for (let n = 1; n <= 60; n++) {
      const pays = n % 2 === 0;
      const since = new Date(Date.UTC(2026, 0, n, 23, 30)).toISOString();
      await contact.create({
        name: `Person ${n}`,
        born: "1990-05-04",
        team: id,
        fee: n,
        since,
        pays,
      });
      await entry.create({ n });
    }
  });
  await bo.run(() => vote.create({ idea: ideas[1]!.id }));
};
