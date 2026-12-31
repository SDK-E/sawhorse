# integrations

People link their account at an outside service, and the project reads and writes there.

```ts
// src/services.ts
export const calendar = service({
  name: "calendar", address: "https://api.calendar.example/v1",
  link: {
    authorize: "https://calendar.example/authorize", token: "https://calendar.example/token",
    client: () => ({ id: process.env.CAL_ID!, secret: process.env.CAL_SECRET! }),
  }, // or with a key: { key: "API key", help: "Under Settings" }
  account: { get: "/me", id: (me) => me.id, name: (me) => me.email },
});

// sawhorse.config.ts, after import * as services from "./src/services.ts"
export default config({ addOns: [integrations(services)] });

// in an action: with the account of whoever asks
const events = await calendar.for(context).ask("GET /events/:day", { day });

// for agents
export const findEvents = calendar.tool({ name: "find-events", description: "…", asks: "GET /events/:day", inputSchema });
```

- People link at `/accounts`. A page of yours there comes first: `<Accounts />` or `useAccounts()` from `@sdk-e/sawhorse-integrations/react`. Tell the service the address `/api/integrations/calendar/back`.
- `INTEGRATIONS_KEY`, 32 letters or more, locks the keys. To change it: new, comma, old.
- `whose: "organization"`: its owner links, all members use it. In a job: `calendar.for(context, owner)` for each of `await calendar.owners()`.
- Expired keys, limits and short outages are handled. It throws `integrations.not_linked`, `.link_again` (they were told), `.limit`, `.down`, `.refused`, and `.unsure`: it may have been done. `once: "idempotency-key"`, if the service knows that header, lets it write again.
- `firstOf(context, () => a…, () => b…)` asks the second when the first surely did nothing.
- Ask before you use models in the same `execute`, or put those in a `step`.
- A tool that writes waits for a yes.
- When it calls you: `calendar.heard({ name: "moved", verify, account: (m) => m.account, execute: (m, client, context) => … })` answers `/api/webhooks/moved`, for each who linked it.
