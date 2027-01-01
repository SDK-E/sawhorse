# Tell other programs what happens

A customer wants their own program to know the moment an order is paid. They give you an address, and you call it. That is a webhook that goes out. For those that come in, from a payment company for example: `sawhorse docs jobs`.

```
pnpm add @sdk-e/sawhorse-outgoing-webhooks
```

```ts
// sawhorse.config.ts
import { outgoingWebhooks } from "@sdk-e/sawhorse-outgoing-webhooks";
import { config } from "sawhorse";
import { order } from "./src/models/order.ts";

export default config({
  addOns: [
    outgoingWebhooks({
      events: {
        "order.created": order.created(),
        "order.paid": {
          on: order.changed("status"),
          title: "An order was paid",
          when: ({ record }) => record.status === "paid",
        },
      },
    }),
  ],
});
```

At `/webhooks` people add an address, pick what it hears, get a secret for it, send a test, and see what was told lately and whether it arrived. Put `<Webhooks />` from `@sdk-e/sawhorse-outgoing-webhooks/react` on a page of your own to have it elsewhere, and link to it from your menu.

**Each hears only what they may read.** Before something is told, the record is read as the person who gave the address. Who may not see an order isn't told of it, and gets no field that they couldn't read on a page.

## What can be heard

| | |
|---|---|
| `on` | `order.created()`, `order.changed("status")`, `order.removed()`, or a list of them |
| `title` | what people read when they pick it. Left out: its name |
| `when` | only then: `({ record, before, by }) => record.total > 100` |
| `data` | what is told. Left out: the record. `data: (order) => ({ id: order.id })` |
| `to` | only to the addresses of these people: `({ record }) => record.owner`. For `removed()` it has to be there, because nobody can look any more who might read what is gone. Then they get the record as it was |

What is no change of a record you tell yourself, in an action or a job. Name it in `events` without `on`:

```ts
import { tell } from "@sdk-e/sawhorse-outgoing-webhooks";

await tell("report.ready", { month: "2027-01" }, { to: who });
```

`days: 90` keeps what was sent for so long. Left out, it is 30.

## What they get

```
POST /hook
webhook-id: 7bKj3gTHTCOC
webhook-timestamp: 1798761600
webhook-signature: v1,K5oZfzN95Z9UVu1EsfQmfVNQhnkZ2pj9o9NDN/H/pI4=

{"type":"order.paid","timestamp":"2027-01-01T00:00:00.000Z","data":{"id":"…","status":"paid"}}
```

It is signed as the open standard [Standard Webhooks](https://www.standardwebhooks.com) says, and there is a library for the other side in most languages:

```ts
import { Webhook } from "standardwebhooks";

const said = new Webhook(secret).verify(body, headers); // throws when it isn't from you
```

Tell those who build the other side three things. Answer with 200 within 15 seconds, and do the work after. The same message can come twice, with the same `webhook-id`. And two messages may come in another order than they happened: `timestamp` says when.

## When it doesn't arrive

Anything but an answer from 200 to 299 counts as not arrived. It is tried again after 5 seconds, 5 minutes, half an hour, and then ever more slowly, ten times in all over three days. Who answers with `retry-after` is left alone for so long.

When nothing arrived in three days, or the address answers 410, nothing goes there any more. Whoever gave it gets a notice, and turns it on again when it is mended. What was missed can be sent again with a press.

A new secret signs at once, and the old one for one more day, so that nothing is lost while it is changed on the other side.

## Safe for you

An address begins with `https://`. Nothing is sent to an address inside your own network, such as `10.0.0.1` or the page where a cloud keeps its keys, also when a name only leads there, and nobody is sent on from one address to another.

While you develop, only a program on your own machine is really called, `http://localhost:4000/hook`. What would go elsewhere is shown in the window.
