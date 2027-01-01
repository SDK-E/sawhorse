import { action, asProject, z } from "sawhorse";
import { race, runner } from "../models/race.ts";

export const begin = action({
  name: "begin",
  description: "A new race, and who began it runs along",
  execute: async () => {
    const { id } = await race.create({ words: "the quick brown fox" });
    await runner.create({ race: id, name: "Somebody" });
    await asProject(() => race.change(id, { starts: new Date().toISOString() }));
  },
});
export const typed = action({
  name: "typed",
  description: "How far one is",
  inputSchema: z.object({ runner: z.string(), typed: z.number() }),
  execute: ({ runner: id, typed: far }) => runner.change(id, { typed: far }),
});
