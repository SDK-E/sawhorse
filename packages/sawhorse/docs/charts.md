# Charts and sums

How many, how much, and how it went over time. The database adds up, the page draws it, and it changes by itself when somebody makes a record.

```
pnpm add @sdk-e/sawhorse-charts
```

```ts
// sawhorse.config.ts
import { charts } from "@sdk-e/sawhorse-charts";
import { config } from "sawhorse";

export default config({ addOns: [charts()] });
```

```tsx
// src/pages/numbers.tsx
import { Chart, Total } from "@sdk-e/sawhorse-charts/react";
import { Page, useGroups } from "sawhorse/react";
import { sale } from "../models/sale.ts";

export default function Numbers() {
  return (
    <Page title="Numbers">
      <Total of={useGroups(sale, { sum: "price" })} title="Sold so far" />
      <Chart of={useGroups(sale, { by: "paidOn:month", sum: "price" })} />
      <Chart of={useGroups(sale, { by: ["paidOn:month", "kind"] })} title="By kind" />
      <Chart of={useGroups(sale, { by: "kind", sum: "price" })} title="What sells best" />
    </Page>
  );
}
```

`by` decides the form. With a step of time (`:minute` `:hour` `:day` `:week` `:month` `:quarter` `:year`) it is a chart over time, and a second field colors it by kind. Without one it is a list of bars, the longest first. What else `by`, `sum` and `where` can be: `sawhorse docs models`, "Counts and sums".

| | |
|---|---|
| `of` | what `useGroups` gives |
| `value` | which number, when `sum` or `spread` takes several: `"price"` or `"count"`. Left out: the first of them, else the count |
| `limits` | lines across a chart over time, each with its words: `[{ value: 1500, label: "What we want" }]` |
| `title` | what stands above it. Left out: the name of the field |
| `as` | over time: `"columns"` or `"line"`. Left out: columns, and a line from 41 periods on |
| `from` `to` | the first and the last period, also when nothing happened in them: `"2027-01"`, `"2027-01-31"` |
| `most` | so many kinds have a color or a bar of their own, the smaller ones are one together. Left out: 12 bars |
| `colors` | a color of your own for a kind: `{ book: "#257de0" }` |

A month in which nothing was sold is drawn as nothing, not left out. Money in several currencies gives one chart for each, and never one sum. `<Total>` takes `of`, `value` and `title`.

**What was measured.** Temperatures, visits at once, waiting times, prices: ask for `spread`, and the chart draws the average as a line, with a band from the lowest to the highest behind it.

```tsx
<Chart
  of={useGroups(reading, { by: ["at:hour", "house"], spread: "warmth" })}
  limits={[{ value: 34, label: "Too hot" }]}
/>
```

Its side doesn't begin at zero, and where nothing was measured for longer than usual the line has a hole. As a table each place says `21.4 (18.2 – 25.1)`, and each limit stands there in words. `<Total>` gives the average of all. Averages never stand on top of each other: two fields in `by` need a time first.

**For everybody.** A chart is there when the page arrives, also without a script. Under each is the same as a table. One goes through it with the arrow keys, and it reads from right to left where the language does. Its colors stay apart for whoever sees colors differently, in the light and in the dark.

**Only what one may see.** Each person gets the sums of the records they may read. A page for the whole team needs a model whose `read` says so: `"role:keeper"`.

A chart of numbers that aren't records takes the same form:

```tsx
<Chart
  of={{
    of: { name: "visits" },
    by: ["day:day"],
    sum: ["visits"],
    groups: [{ day: "2027-01-01", visits: 340 }],
  }}
/>
```
