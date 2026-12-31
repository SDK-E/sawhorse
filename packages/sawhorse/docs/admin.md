# Admin

Pages for whoever runs the project, at `/admin`. They are made from what the project already says, so there is nothing to write.

```
pnpm add @sdk-e/sawhorse-admin
```

```ts
// sawhorse.config.ts
import { admin } from "@sdk-e/sawhorse-admin";
import { config } from "sawhorse";

export default config({
  auth: { roles: { admin: ["ana@shop.example"] } },
  addOns: [admin()],
});
```

| | What is there |
|---|---|
| Now | what waits for a yes, what failed in the last 7 days, what is at work |
| Data | every model: its records, a search, a form, and the history of each record |
| Actions | every action, workflow and job: its form, who may, and how it went lately |
| People | who signed in, their roles, and a button that locks somebody out |
| Agents | their runs, their tokens, and what they cost |

A call opens with its steps and all it changed, and can be taken back from there.

## Who gets in

People with the role `admin`. Others: `admin({ roles: ["keeper"] })`. The key of a program never gets in. People and their roles are shown to the role `admin` alone, whatever `roles` says.

The pages give no rights. Whoever looks sees the records that the model lets them read anywhere else, and changes those it lets them write. A list that stays empty says which rule it is. To see every record there, put the role into the model:

```ts
// src/models/order.ts
import { field, model } from "sawhorse";

export const order = model({
  name: "order",
  fields: { what: field.text() },
  read: ["own", "role:admin"],
  write: ["own", "role:admin"],
});
```

What they change stands in the history under their name.

## Errors

Of the calls of others one sees which action, when, how many tries and the kind of error. Not its text, nor what went in: both often hold somebody's name or message. `admin({ readErrors: true })` adds a button that shows the text, and each reading is written down.

An error that nobody declared has no kind. The page then gives the number of the call, and the server's output has the rest beside it.

## What agents cost

```ts
admin({ prices: { "some-model": { read: 3, written: 15 } }, currency: "EUR" });
```

That is for a million tokens. Without it the page shows tokens only.
