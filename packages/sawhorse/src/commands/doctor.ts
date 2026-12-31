import { loadOnce } from "../load.ts";
import { databaseOf, missingBefore, missingMail } from "../project.ts";
import { problemLines, YES } from "../terminal.ts";

/** Prints what is missing before the project can go live, each with its repair. */
export async function doctor(root: string, json: boolean): Promise<number> {
  const { things, config } = await loadOnce(root);
  const missing = [...(await missingBefore(root, things, config)), ...missingMail(config)];
  if (!databaseOf(root, false))
    missing.push(
      "DATABASE_URL is missing. While you develop, the data is in .sawhorse/data; live it needs its own place: postgres://… or file:data.",
    );
  if (config.model === "stand-in")
    missing.push(
      'No model is named, so a stand-in answers. Put model: "anthropic/claude-sonnet-5-6" in sawhorse.config.ts.',
    );
  if (json) console.log(JSON.stringify({ missing }));
  else if (missing.length === 0) console.log(`  ${YES} Ready to go live.`);
  else for (const line of missing) console.log(problemLines(line));
  return missing.length > 0 ? 1 : 0;
}
