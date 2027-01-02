# Sample data

A page with nothing on it says little. `sample` makes records with values that fit:

```ts
// src/seed.ts
import { person, sample } from "sawhorse/test";
import { bed } from "./models/bed.ts";
import { plant } from "./models/plant.ts";

export default async () => {
  const ana = await person("ana@garden.example");
  await ana.run(async () => {
    await sample(bed, 4);
    await sample(plant, 20, { ripe: (n) => n < 5, kind: "herb" });
  });
};
```

```
pnpm sawhorse seed             # 4 bed, 20 plant
pnpm sawhorse seed --fresh     # the models are emptied first
```

While `pnpm dev` runs, the work is done in there: what `src/seed.ts` prints stands in that terminal, and a variable such as `DAYS=20 pnpm sawhorse seed` has to be given to `pnpm dev`.

Then sign in on `/sign-in` as `ana@garden.example`: while you develop, the code is in the terminal. What everybody may read is there without that.

`sample(model, many, values)` goes by the name and the kind of each field: `email` is an address, `city` a city, a choice one of its choices, `ends` comes after `starts`, a number stays between its limits. A link leads to a record that is there, and if there is none, it is made. They are the same each time, so a test can count on them, and a second round goes on where the first ended. What you say in `values` counts instead: one value for all, or a function of the number, from 0. What nobody can guess, such as a text with a pattern, it asks for by name. It gives the records it made.

It works in a test too: `await ana.run(() => sample(plant, 3))`.

`--fresh` only empties what is on this computer: when `DATABASE_URL` leads to another one, it refuses. Nothing of this gets into a built project.
