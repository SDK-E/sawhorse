import { SawhorseError } from "@sdk-e/sawhorse-core";
import { quiet, stage } from "./stage.ts";

const Real = Date;
let ahead = 0;
/** The clock of the program, `ahead` of the real one. The database in memory reads it too. Dates already stored stay as they are. */
const Moved: DateConstructor = new Proxy(Real, {
  construct: (made, given) =>
    new made(...((given.length > 0 ? given : [Real.now() + ahead]) as [number])),
  get: (made, key) => (key === "now" ? () => Real.now() + ahead : Reflect.get(made, key, made)),
});

/** Goes on to another day, for the project and its database: `travel("3 days")`, `travel("2027-03-01T08:00:00Z")`. What is due by then happens, a job that was missed several times once. */
export async function travel(to: string): Promise<void> {
  const here = await stage();
  const { rows } = here.machine;
  if (!here.passing) throw new SawhorseError("forbidden", "Time only moves in tests.");
  const goal = /^\d{4}-/.test(to) ? "$1::timestamptz" : "now() + $1::interval";
  const [found] = await rows<{ ms: number }>(
    `select (extract(epoch from ${goal} - now()) * 1000)::float8 as ms`,
    [to],
  );
  if (found!.ms < 0) throw new SawhorseError("invalid_input", "Time only goes on.");
  ahead += found!.ms;
  globalThis.Date = Moved;
  await rows("select pg_notify('sawhorse', '')");
  await quiet(here);
}
