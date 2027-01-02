import { browser } from "@sdk-e/sawhorse-browser";
import { holidays } from "@sdk-e/sawhorse-holidays";
import { runCode } from "@sdk-e/sawhorse-sandbox";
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
/** Somebody's program works on a file, in a room it can't leave. */
export const reckon = action({
  name: "reckon",
  description: "How much all have typed, reckoned by a program in a closed room",
  effect: "read",
  execute: async () => {
    const all = await runner.list();
    const { output } = await runCode({
      command: `python3 -c "print(sum(int(one) for one in open('typed.txt')), 'letters')"`,
      files: { "typed.txt": all.map((one) => `${one.typed}\n`).join("") },
    });
    return output.trim();
  },
});
/** The project looks at a page of its own, as an agent would. It asks nobody outside. */
const home = process.env.APP_URL ?? "http://localhost:3000";
const [open] = browser({ sites: [new URL(home).host], program: process.env.CHROME });
export const lookAt = action({
  name: "look-at",
  description: "What a browser reads on the page with the map",
  effect: "read",
  execute: async (_, context) => {
    const { title } = await open.execute({ address: new URL("/map", home).href }, context);
    return title;
  },
});
