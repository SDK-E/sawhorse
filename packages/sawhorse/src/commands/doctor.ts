import { loadOnce } from "../load.ts";
import { databaseOf, missingBefore, missingMail, missingModel } from "../project.ts";
import { problemLines, YES } from "../terminal.ts";

/** Prints what is missing before the project can go live, each with its repair. */
export async function doctor(root: string, json: boolean): Promise<number> {
  const { things, config } = await loadOnce(root);
  const missing = [
    ...(await missingBefore(root, things, config)),
    ...missingModel(things, config),
    ...missingMail(config),
  ];
  if (!databaseOf(root, false))
    missing.push(
      "DATABASE_URL is missing. While you develop, the data is in .sawhorse/data; live it needs its own place: postgres://… or file:data.",
    );
  if (json) console.log(JSON.stringify({ missing }));
  else if (missing.length === 0) console.log(`  ${YES} Ready to go live.`);
  else for (const line of missing) console.log(problemLines(line));
  return missing.length > 0 ? 1 : 0;
}
