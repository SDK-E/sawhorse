import { workflow, z } from "sawhorse";

export const myThing = workflow({
  name: "my-thing",
  description: "What it does and when to use it",
  inputSchema: z.object({ text: z.string() }),
  execute: ({ text }) => ({ text }),
});
