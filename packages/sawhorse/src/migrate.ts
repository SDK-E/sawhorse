import { SawhorseError } from "@sdk-e/sawhorse-core";
import { planFor, type Described } from "@sdk-e/sawhorse-core/part";
import type { Thing } from "./find.ts";

/** Prints how the tables of a live project would change to fit its models. With `yes` it changes them: all, or none. */
export async function migrate(
  address: string | undefined,
  things: readonly Thing[],
  { yes, json }: { yes?: boolean; json?: boolean },
): Promise<number> {
  if (!address)
    throw new SawhorseError(
      "not_configured",
      "Set DATABASE_URL to the data of the live project. While you develop, tables change by themselves.",
    );
  const models = things.filter(({ kind }) => kind === "model").map(({ made }) => made as Described);
  const plan = await planFor(address, models, yes);
  if (json) console.log(JSON.stringify(plan ?? null, null, 2));
  else if (!plan) console.log("  Nothing is there yet. The first start makes the tables.");
  else {
    for (const { model, says } of plan) console.log([`  ${model}`, ...says].join("\n    "));
    if (plan.length === 0) console.log("  Nothing to change.");
    else console.log(yes ? "  ✓ Done." : "  Nothing was done yet. To do it: migrate --yes");
  }
  return 0;
}
