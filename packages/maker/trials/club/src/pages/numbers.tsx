import { Chart, Total } from "@sdk-e/sawhorse-charts/react";
import { Page, useGroups } from "sawhorse/react";
import { sale } from "../models/sale.ts";

/** Counts and sums, each drawn in another way. */
export default function Numbers() {
  const year = { on: { from: "2026-01-01", to: "2026-12-31" } };
  return (
    <Page title="What the club sells" wide>
      <Total of={useGroups(sale, { sum: "price", where: year })} title="In 2026" />
      <Chart of={useGroups(sale, { by: "on:month", sum: "price" })} to="2027-01" />
      <Chart of={useGroups(sale, { by: ["on:month", "kind"], sum: "price" })} title="By kind" />
      <Chart of={useGroups(sale, { by: ["at:day", "kind"] })} title="Every day" />
      <Chart of={useGroups(sale, { by: "seller", sum: "price" })} title="Who sold" most={5} />
      <Chart of={useGroups(sale, { by: ["kind", "seller"] })} title="What and who" />
      <Chart of={useGroups(sale, { by: "on:week", where: { price: { above: 9000 } } })} title="Nothing" />
    </Page>
  );
}
