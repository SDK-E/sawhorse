# Company login

The people of a company sign in to your project with the login they have at work: Microsoft, Google, Okta or any other with SAML or OpenID Connect. Larger companies ask for it before they buy.

```
pnpm add @sdk-e/sawhorse-company-login
```

```ts
// sawhorse.config.ts
import { companyLogin } from "@sdk-e/sawhorse-company-login";
import { config } from "sawhorse";

export default config({
  auth: { organizations: true },
  addOns: [companyLogin()],
});
```

- The owner or an admin of an organization sets it up alone, at `/account/company-login`: what to enter there, what to enter here, and a record that proves whose domain it is. You do nothing.
- Nobody sees a new button. At the sign-in page people type their address as before. Does it belong to such a company, then they go to its login, and come back signed in.
- They join the organization as `member` with their first visit. Accounts they had before stay theirs.
- `APP_URL` has to be set, with `https://`: that is the address companies enter.
- Link the page where owners look after their organization. The account pages of `@sdk-e/sawhorse-accounts` do so by themselves.

## What it holds to

- A login counts only for addresses of the domain that was proven, and never for one below it.
- An answer counts once, for some minutes, for the question and the browser it belongs to. Each has to be signed with SHA-256 or better. Those that a login sends unasked are refused.
- Twelve forged answers are tried before each release, among them a changed one, a wrapped one and one for another program.

## Good to know

- **Not tried yet with a real login service.** It was tested against a stand-in that speaks SAML and OpenID Connect, not against Microsoft, Google or Okta themselves. Try it with yours before you promise it to a company, and tell us in an issue how it went.
- Whoever loses their account at work can't sign in again, but who is signed in stays so for up to 30 days. Take them out of the organization, and what belongs to it is closed to them at once.
- A code by mail isn't switched off for these people: an app of yours that asks for one still gets it. It goes to their address at work.
