import { accounts } from "@sdk-e/sawhorse-accounts";
import { config } from "sawhorse";

export default config({
  name: "{{name}}",
  // Who decides what becomes of an idea. Sign in with this address to be one of them.
  auth: { roles: { keeper: [process.env.KEEPER ?? "keeper@example.com"] } },
  addOns: [accounts()], // the pages at /account
});
