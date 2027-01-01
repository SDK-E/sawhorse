# outgoing-webhooks

Other programs hear what happens in a project, the moment it happens. An add-on for `sawhorse`.

    pnpm add @sdk-e/sawhorse-outgoing-webhooks

    // sawhorse.config.ts
    outgoingWebhooks({
      events: {
        "order.created": order.created(),
        "order.paid": {
          on: order.changed("status"),
          title: "An order was paid",
          when: ({ record }) => record.status === "paid",
        },
        "report.ready": { title: "A report can be fetched" },
      },
    })

- People give an address at `/webhooks`, pick what it hears, and get a secret for it. `<Webhooks />` from `@sdk-e/sawhorse-outgoing-webhooks/react` puts the same on a page of yours.
- Each address is told only what whoever gave it may read.
- `await tell("report.ready", { month }, { to: who })` in an action or a job tells of what is no change of a record.
- Signed as standardwebhooks.com says, so that there is a library for the other side in most languages.
- What doesn't arrive is tried again, ten times in all over three days. Then, or when the address says 410, nothing goes there any more and its owner is told.
- Nothing is sent to addresses inside your own network, also when a name only leads there.

All of it: `pnpm sawhorse docs outgoing-webhooks`.
