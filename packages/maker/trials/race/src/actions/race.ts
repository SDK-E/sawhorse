import { holidays } from "@sdk-e/sawhorse-holidays";
import { action, asProject, z } from "sawhorse";
import { addDays, addWorkingDays, today } from "sawhorse/helpers";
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
/** Nobody runs on a holiday. Anybody may ask: it reads nothing of the project. */
export const nextRace = action({
  name: "next-race",
  description: "The first working day from tomorrow on, and the next holiday in France",
  effect: "read",
  execute: () => {
    const free = holidays("FR", { from: today(), to: addDays(today(), 200) });
    return { day: addWorkingDays(today(), 1, { holidays: free }), free: free[0]!.name };
  },
});
