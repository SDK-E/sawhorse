import { tool } from "@sdk-e/sawhorse-core";
import { build, slackAt } from "./house.ts";

/** Answers in Slack. */
const echo = {
  ...tool({
    name: "echo",
    execute: ({ message }: { message: string }) => ({ text: `heard ${message}` }),
  }),
  kind: "agent",
  channels: ["slack"],
};
/** The same project in as many programs as one likes. */
export const program = (database: string, company: string, works = true) =>
  build({ slack: slackAt(company) }, { more: [echo], database, works });
const [, file = "", database, company] = process.argv;
if (file.endsWith("worker.ts")) await program(database!, company!);
