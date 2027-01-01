import { randomBytes } from "node:crypto";
import { action, asProject, SawhorseError, type Action } from "@sdk-e/sawhorse-core";
import { z } from "zod";
import { address, choice, choose, notification } from "./models.ts";
import { inner, wayTo, type Here } from "./options.ts";

export type Where = { channel: string; to: string };
/** Somebody proved that this is theirs. One browser or account belongs to who used it last. */
export const connected = inner("connected-address", 1, (where: Where, { who }) =>
  asProject(async () => {
    for (const { id } of await address.list({ where })) await address.remove(id);
    await address.create({ ...where, owner: who! });
  }),
);
/** From a mail, where nobody signed in: whoever has it may stop more like it. */
export const stop = inner("stop-mails", 1, ({ owner, off }: { owner: string; off: string }) =>
  choose(owner, {}, [off]),
);

/** A browser gives an address of its maker's push service. We call nobody else. */
const SERVICES =
  /^(fcm\.googleapis\.com|([\w-]+\.)+(push\.services\.mozilla|push\.apple|notify\.windows)\.com)$/;
const endpoint = z.url({ protocol: /^https$/, hostname: SERVICES });
const browser = z.object({ endpoint, keys: z.object({ p256dh: z.string(), auth: z.string() }) });

/** What a person does with what they are told: buttons of the inbox, and of any other page. */
export const ownOf = (here: Here): Action[] => [
  action({
    name: "read-notifications",
    description: "Marks these notifications as read, or all of them.",
    inputSchema: z.object({ ids: z.array(z.string()).optional() }),
    async execute({ ids }) {
      const those = await notification.list({ where: { read: false, id: ids }, limit: 500 });
      for (const { id } of those) await notification.change(id, { read: true });
    },
  }),
  action({
    name: "choose-notifications",
    description: "Says what this person wants to be told, and when it has to be quiet.",
    // Without a default: what isn't sent stays as it is.
    inputSchema: choice.schema.partial().extend({ off: z.array(z.string()).optional() }),
    execute: async (input, { who }) => void (await choose(who!, input)),
  }),
  action({
    name: "connect-notifications",
    description: "Push for this browser, or a code to send in a chat within 15 minutes.",
    inputSchema: z.object({ channel: z.string(), browser: browser.optional() }),
    async execute({ channel, browser: found }, context): Promise<string | void> {
      if (found) return context.call(connected, { channel: "push", to: JSON.stringify(found) });
      if (channel !== "push" && wayTo(here, channel))
        return `connect-${randomBytes(12).toString("base64url")}`;
      throw new SawhorseError("not_found", `Nothing here reaches ${channel}.`);
    },
  }),
  { ...address.tools.remove, kind: "action", name: "forget-notification-address" },
];
