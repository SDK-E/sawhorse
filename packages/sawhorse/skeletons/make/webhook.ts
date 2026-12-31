import { createHmac, timingSafeEqual } from "node:crypto";
import { webhook, z } from "sawhorse";

export const myThing = webhook({
  name: "my-thing",
  inputSchema: z.object({ id: z.string() }),
  // As the company describes it. Here: the body, signed with a secret both know.
  verify: ({ body, headers }) => {
    const signed = createHmac("sha256", process.env.MY_THING_SECRET!)
      .update(body)
      .digest();
    const given = Buffer.from(headers.get("x-signature") ?? "", "hex");
    return given.length === signed.length && timingSafeEqual(given, signed);
  },
  execute: ({ id }) => ({ id }),
});
