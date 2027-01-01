import { accounts } from "@sdk-e/sawhorse-accounts";
import { admin } from "@sdk-e/sawhorse-admin";
import { charts } from "@sdk-e/sawhorse-charts";
import { outgoingWebhooks } from "@sdk-e/sawhorse-outgoing-webhooks";
import { settings } from "@sdk-e/sawhorse-settings";
import { spreadsheets } from "@sdk-e/sawhorse-spreadsheets";
import { config } from "sawhorse";
import { idea } from "./src/models/idea.ts";
import * as values from "./src/settings.ts";

export default config({
  name: "club",
  auth: { roles: { keeper: ["keeper@example.com"], admin: ["keeper@example.com"] } },
  addOns: [
    accounts(),
    admin(),
    charts(),
    outgoingWebhooks({ events: { "idea.created": idea.created() } }),
    settings(values),
    spreadsheets({ fill: ["create-contact"] }),
  ],
});
