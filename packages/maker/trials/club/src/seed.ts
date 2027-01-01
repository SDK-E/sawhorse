import { person } from "sawhorse/test";
import { team, contact } from "./models/contact.ts";
import { entry } from "./models/entry.ts";
import { evening } from "./models/evening.ts";
import { idea } from "./models/idea.ts";
import { sale } from "./models/sale.ts";
import { vote } from "./models/vote.ts";

const TITLES = [
  "A longer table",
  "Coffee on Sundays",
  "A shelf to swap books",
  "Lights by the door",
];

const SELLERS = ["Ana", "Bo", "Kim", "Somebody with a rather long name from far away", "Lu", "Mo", "Ada"];

/** What `pnpm sawhorse seed` puts into the data you build with. It never runs where people are. */
export default async () => {
  const ana = await person("ana@club.example");
  const bo = await person("bo@club.example");
  const kim = await person("kim@club.example", "keeper"); // sign in with this address to decide
  const ideas = await ana.run(() => Promise.all(TITLES.map((title) => idea.create({ title }))));
  for (const who of [ana, bo]) await who.run(() => vote.create({ idea: ideas[0]!.id }));
  const inDays = (many: number, hour: number) =>
    new Date(new Date().setUTCHours(hour, 0, 0, 0) + many * 86_400_000).toISOString();
  await kim.run(async () => {
    const place = "The old workshop, 12 Mill Lane";
    await evening.create({ title: "Mend it together", place, starts: inDays(4, 18), ends: inDays(4, 21) });
    await evening.create({ title: "A film", place, starts: inDays(11, 19), off: true });
  });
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
  await kim.run(async () => {
    for (let n = 0; n < 240; n += 1) {
      // Another number for each, the same every time. May and June stay empty, and some of it was given back.
      const any = (n * 7919 + 13) % 1009;
      const month = [0, 1, 2, 3, 6, 7, 8, 9, 10, 11][any % 10]!;
      const day = new Date(Date.UTC(2026, month, 1 + (any % 28), n % 24));
      const at = day.toISOString();
      const kind = (["ticket", "book", "drink"] as const)[(any >> 2) % 3]!;
      const seller = n % 7 ? SELLERS[(any * 3 + n) % SELLERS.length]! : undefined;
      const price = n % 9 === 0 ? -30 : 4 + ((n * 37) % 90) / 2;
      await sale.create({ on: at.slice(0, 10), at, kind, price, ...(seller && { seller }) });
    }
  });
};
