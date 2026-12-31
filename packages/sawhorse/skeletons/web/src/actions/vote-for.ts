import { action, z } from "sawhorse";
import { vote } from "../models/vote.ts";

export const voteFor = action({
  name: "vote-for",
  description: "Votes for an idea, or takes the vote back",
  roles: ["user"],
  inputSchema: z.object({ idea: z.string() }),
  execute: async ({ idea }, { who }) => {
    const [mine] = await vote.list({ where: { idea, owner: who } });
    if (mine) await vote.remove(mine.id);
    else await vote.create({ idea });
    return { voted: !mine };
  },
});
