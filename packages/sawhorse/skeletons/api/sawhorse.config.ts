import { accounts } from "@sdk-e/sawhorse-accounts";
import { config } from "sawhorse";

export default config({
  name: "{{title}}",
  // People sign in and make keys for their programs. Who may move a parcel is named here.
  auth: { apiKeys: true, roles: { courier: [process.env.COURIER ?? "courier@example.com"] } },
  addOns: [accounts()], // the pages at /account
});
