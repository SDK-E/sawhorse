import { config } from "sawhorse";

export default config({
  name: "{{title}}",
  model: "anthropic/claude-sonnet-5-6", // needs ANTHROPIC_API_KEY in .env. Without it a stand-in answers
});
