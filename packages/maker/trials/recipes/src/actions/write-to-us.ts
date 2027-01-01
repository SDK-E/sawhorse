import { action } from "sawhorse";
import { letter } from "../models/letter.ts";

export const writeToUs = action({
  name: "write-to-us",
  description: "Sends us a message",
  limit: "5 per hour",
  inputSchema: letter.pick("name", "email", "message"),
  execute: async (values) => {
    await letter.create(values);
    return { sent: true };
  },
});
