import { field } from "sawhorse";
import { setting } from "../src/index.ts";
import { build } from "./house.ts";

/** One of several programs of a project. It says what it sees, and with a "write" also what it changed. */
const [, , database, write] = process.argv;
const seats = setting(field.number().default(0), { by: ["person"] });
const house = await build({ seats }, { database: database! });
let last = -1;
setInterval(() => {
  const now = seats.get({ who: null });
  if (now !== last) console.log(`sees ${(last = now)}`);
}, 5);
for (let n = Number(write); n; n++) {
  await house.set("seats", n);
  console.log(`changed ${n}`);
}
