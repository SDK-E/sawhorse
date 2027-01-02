import { config } from "sawhorse";

export default config({
  name: "{{title}}",
  // Whoever signs in with this address may read what people write to you.
  auth: { roles: { editor: [process.env.EDITOR_MAIL ?? "editor@example.com"] } },
});
