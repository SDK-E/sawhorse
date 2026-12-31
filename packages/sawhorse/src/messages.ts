import { createMessages, type Way } from "@sdk-e/sawhorse-messages";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { AddOn } from "./add-ons.ts";
import type { Config } from "./config.ts";
import { translatorFor } from "./words.ts";

/** `"Tools <hello@tools.example>"` in the name of somebody else, from the same address. */
const inNameOf = (from: string, sender?: string): string =>
  sender ? `"${sender.replace(/["\\\r\n]/g, "")}" <${/<(.+)>/.exec(from)?.[1] ?? from}>` : from;

/** Messages to people, added the way an add-on is. In development `show` gets all of them and nothing leaves. */
export const messagesOf = ({ mail }: Config): AddOn => ({
  name: "messages",
  async begin({ things, ...here }) {
    const { models, actions, handler } = await createMessages({
      ...here,
      say: (text, language) => translatorFor(language)(text),
      languageOf: async (who) => {
        const text = "select sawhorse.language_of($1) as is";
        return (await here.machine.rows<{ is?: string }>(text, [who]))[0]!.is;
      },
      mail:
        mail &&
        (({ sender, ...one }) => mail.provider({ ...one, from: inNameOf(mail.from, sender) })),
      ways: () =>
        things()
          .filter(({ kind }) => kind === "way")
          .map(({ made }) => made as Way),
    });
    const small = new Hono().use(bodyLimit({ maxSize: 1_000_000 }));
    small.all("*", ({ req }) => handler(req.raw));
    return { things: [...models, ...actions], answer: (request) => small.fetch(request) };
  },
});
