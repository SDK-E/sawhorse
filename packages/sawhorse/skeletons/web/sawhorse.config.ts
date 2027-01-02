import { accounts } from "@sdk-e/sawhorse-accounts";
import { config } from "sawhorse";

export default config({
  name: "{{title}}",
  // Who decides what becomes of an idea. Sign in with this address to be one of them.
  auth: { names: true, roles: { keeper: [process.env.KEEPER ?? "keeper@example.com"] } },
  addOns: [accounts()], // the pages at /account
});
