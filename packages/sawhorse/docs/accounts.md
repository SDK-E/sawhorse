# Accounts

The pages where people look after their account: in your own frame, in your look, in the language of the page.

```
pnpm add @sdk-e/sawhorse-accounts
```

```ts
// sawhorse.config.ts
import { accounts } from "@sdk-e/sawhorse-accounts";
import { config } from "sawhorse";

export default config({
  auth: { organizations: true, apiKeys: true }, // only if you want them
  addOns: [accounts()],
});
```

| | |
|---|---|
| `/account` | the name, the language, a copy of all that is known about them, closing the account |
| `/account/devices` | where they are signed in, and their passkeys |
| `/account/keys` | keys for other programs, with `apiKeys: true` |
| `/account/organization` | who is in it, inviting, roles, leaving, with `organizations: true` |

Link to `/account` from your menu.

## One of them your own way

A file of yours takes the place of one page and leaves the others: `src/pages/account/devices.tsx` is then the page for devices. To add to one, stand your own around ours:

```tsx
// src/pages/account.tsx
import { Account } from "@sdk-e/sawhorse-accounts/react";
import { Button } from "sawhorse/react";

export default () => <Account><Button href="/orders">Your orders</Button></Account>;
```

`Devices`, `Keys` and `Organization` are there in the same way. The words are changed in `src/words`: `sawhorse docs languages`.

## The copy, and closing an account

The copy is one file with their records, all they asked for and their devices, also of the organizations they are in.

Closing the account removes their records as `forget` does, and an organization in which nobody else is. What they did in one with others stays there, without a name. Who is the only owner of one with others is asked to name another one first. What you keep outside of models, such as at a payment company, is yours to remove.

Both want a sign-in of the last ten minutes, and so does making a key or a passkey.

## From a page of your own

With `ask`, also without the add-on:

| | |
|---|---|
| `/api/auth/organization/create` | `{ name, slug }`, and whoever does it is its owner |
| `/api/auth/organization/invite-member` | `{ email, role: "member" }`: they get a mail that leads to `/sign-in` |
| `/api/auth/organization/set-active` | `{ organizationId }`, `null` for oneself |
| `/api/auth/api-key/create` | `{ name, metadata: { actions: ["quote-delivery"] } }` gives `key`, once. It wants a fresh sign-in |
| `/api/auth/api-key/delete` | `{ keyId }`: it is dead at once |
| `/api/auth/copy` | gives the copy, without anything sent |
| `/api/auth/forget-me` | `{}` closes the account |
| `/api/auth/sign-out` | `{}` |

A program sends `authorization: Bearer <key>`. It may do what `actions` names and nothing else, in the name of the person who made it, and what needs a yes waits for them in the project. What their role allows, it may: whoever makes a key names what it is for, and so says yes to that beforehand. For the list of a model, name `list-garden-tool`.
