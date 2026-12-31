import { plugIn } from "./company.ts";
import { build } from "./house.ts";

/** The same shop in as many programs as one likes. */
const [, , database, company] = process.argv;
await build(
  { provider: plugIn(company!), invoices: { seller: "Shop" }, payouts: plugIn(company!) },
  { database: database! },
);
