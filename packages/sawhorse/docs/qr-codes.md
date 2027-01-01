# QR codes

Tickets at a door, parcels on a shelf, a table in a restaurant, a second device to sign in: a code on one side, a camera on the other.

```
pnpm add @sdk-e/sawhorse-qr-codes
```

```ts
// sawhorse.config.ts
import { qrCodes } from "@sdk-e/sawhorse-qr-codes";
import { config } from "sawhorse";

export default config({ addOns: [qrCodes()] });
```

## Show one

```tsx
import { QrCode } from "@sdk-e/sawhorse-qr-codes/react";

<QrCode value={`https://club.example/tickets/${ticket.key}`} title="Your ticket" />;
```

With an address in it, the camera of any phone opens that page. `title` is what people hear who can't see it. `size` is its width in pixels, 200 if left out. It is black on white with a white edge, also on a dark page: a camera needs both.

It stands on a [paper](pdf.md) in the same way. Make it two centimetres wide at least, and wider when it holds more: a short address is read fastest. On the server `qrCode("…")` from `@sdk-e/sawhorse-qr-codes` gives the text of an SVG, for a file or a label.

## Read one

```tsx
import { QrReader } from "@sdk-e/sawhorse-qr-codes/react";
import { useAction } from "sawhorse/react";

const { run, status } = useAction(checkIn);

<QrReader more onRead={(text) => void run({ code: text })} />;
```

The camera goes on when somebody presses the button, and off after the first code. With `more` it stays on until it is turned off, and the same code counts again once it was away for two seconds. Whoever has no camera, or doesn't allow it, chooses a picture with the code in it. All of it happens in the browser, and no picture leaves the device.

A browser opens the camera only on a page with `https://`, and on `localhost`. To try it with your phone while you build, [put the project on a server](live.md) first.

## A ticket that counts once

Anybody can copy a code, and anybody can write one. So what stands in it is only a key, and an action decides what it is good for:

```ts
// src/models/ticket.ts
import { randomBytes } from "node:crypto";
import { field, model } from "sawhorse";

export const ticket = model({
  name: "ticket",
  fields: {
    key: field.text().default(() => randomBytes(16).toString("base64url")),
    used: field.time().optional(),
  },
  unique: ["key"],
});
```

```ts
// src/actions/check-in.ts
import { action, asProject, SawhorseError, z } from "sawhorse";
import { ticket } from "../models/ticket.ts";

export const checkIn = action({
  name: "check-in",
  roles: ["door"],
  inputSchema: z.object({ code: z.string() }),
  execute: ({ code }) =>
    asProject(async () => {
      const [one] = await ticket.list({ where: { key: code.split("/").at(-1)! } });
      if (!one) throw new SawhorseError("not_found", "This is no ticket of ours.");
      if (one.used) throw new SawhorseError("conflict", "This ticket was used already.");
      // Of two doors that read it at the same moment, one gets in.
      await ticket.change(one.id, { used: new Date().toISOString() }, { used: null });
    }),
});
```
