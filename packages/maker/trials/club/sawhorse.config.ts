import { accounts } from "@sdk-e/sawhorse-accounts";
import { admin } from "@sdk-e/sawhorse-admin";
import { settings } from "@sdk-e/sawhorse-settings";
import { spreadsheets } from "@sdk-e/sawhorse-spreadsheets";
import { config } from "sawhorse";
import * as values from "./src/settings.ts";

export default config({
  name: "club",
  auth: { roles: { keeper: ["keeper@example.com"], admin: ["keeper@example.com"] } },
  addOns: [accounts(), admin(), settings(values), spreadsheets({ fill: ["create-contact"] })],
});
