# charts

How many, how much, and how it went over time: charts of what the database adds up, drawn with the page, and changing by themselves. An add-on for `sawhorse`.

    pnpm add @sdk-e/sawhorse-charts

    // sawhorse.config.ts
    export default config({ addOns: [charts()] });

    // a page
    import { Chart, Total } from "@sdk-e/sawhorse-charts/react";

    <Total of={useGroups(sale, { sum: "price" })} title="Sold so far" />
    <Chart of={useGroups(sale, { by: "paidOn:month", sum: "price" })} />
    <Chart of={useGroups(sale, { by: ["paidOn:month", "kind"] })} title="By kind" />
    <Chart of={useGroups(sale, { by: "kind", sum: "price" })} />
    <Chart of={useGroups(visit, { by: "at:hour", spread: "seconds" })} limits={[{ value: 60, label: "Too slow" }]} />

- With a step of time in `by` (`:minute` `:hour` `:day` `:week` `:month` `:quarter` `:year`) it is a chart over time, and a second field colors it by kind. Without one it is a list of bars, the longest first.
- `spread` is for what was measured, such as prices, load, waiting times or temperature: the average as a line, a band from the lowest to the highest, and a hole where nothing was measured. `limits` are lines across it. The table says all of it in words.
- A period in which nothing was sold is drawn as nothing. Currencies never come into one sum.
- Under each chart stands the same as a table. It is there without a script, and the arrow keys go through it.
- Everybody gets the sums of the records they may read.

All of it: `pnpm sawhorse docs charts`.
