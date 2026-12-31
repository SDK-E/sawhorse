import { agent } from "sawhorse";

export const myThing = agent({
  name: "my-thing",
  description: "What one can ask it",
  instructions: "Who you are and how you work.",
  tools: {},
});
