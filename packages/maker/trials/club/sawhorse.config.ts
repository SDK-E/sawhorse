import { accounts } from "@sdk-e/sawhorse-accounts";
import { admin } from "@sdk-e/sawhorse-admin";
import { calendarFeeds } from "@sdk-e/sawhorse-calendar-feeds";
import { charts } from "@sdk-e/sawhorse-charts";
import { companyLogin } from "@sdk-e/sawhorse-company-login";
import { outgoingWebhooks } from "@sdk-e/sawhorse-outgoing-webhooks";
import { qrCodes } from "@sdk-e/sawhorse-qr-codes";
import { settings } from "@sdk-e/sawhorse-settings";
import { spreadsheets } from "@sdk-e/sawhorse-spreadsheets";
import { config } from "sawhorse";
import { evenings } from "./src/calendars.ts";
import { idea } from "./src/models/idea.ts";
import * as values from "./src/settings.ts";

export default config({
  name: "club",
  auth: { organizations: true, roles: { keeper: ["keeper@example.com"], admin: ["keeper@example.com"] } },
  addOns: [
    accounts(),
    admin(),
    calendarFeeds({ feeds: [evenings] }),
    charts(),
    companyLogin(),
    outgoingWebhooks({ events: { "idea.created": idea.created() } }),
    qrCodes(),
    settings(values),
    spreadsheets({ fill: ["create-contact"] }),
  ],
});
