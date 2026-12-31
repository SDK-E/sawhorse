import { build } from "./house.ts";

/** A program of the project on its own, for tests that kill it. */
const { url } = await build(
  { place: process.env["PLACE"]!, limit: "100000 per hour" },
  { database: process.env["DATABASE"]!, port: Number(process.env["PORT"]) },
);
console.log(url);
