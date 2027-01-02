# company-login

The people of a company sign in to your project with the login they have at work: Microsoft, Google, Okta or any other with SAML or OpenID Connect. Larger companies ask for it before they buy. An add-on for `sawhorse`, 0.80 or newer.

    pnpm add @sdk-e/sawhorse-company-login

    // sawhorse.config.ts
    import { companyLogin } from "@sdk-e/sawhorse-company-login";

    auth: { organizations: true },
    addOns: [companyLogin()],

- The owner or an admin of an organization sets it up alone, at `/account/company-login`: what to enter there, what to enter here, and a record that proves whose domain it is. You do nothing.
- Nobody sees a new button. At the sign-in page people type their address as before. Does it belong to such a company, then they go to its login, and come back signed in.
- An owner or an admin may allow only this login. Codes, passkeys and other accounts then stop working for everybody with an address of that domain, and whoever is in signs in once more. Owners keep their code, so that a login that breaks shuts nobody out for good.
- They join the organization as `member` with their first visit. Accounts they had before stay theirs.
- `APP_URL` has to be set, with `https://`: that is the address companies enter.
- Link the page where owners look after their organization. The account pages of `@sdk-e/sawhorse-accounts` do so by themselves.

## What it holds to

- A login counts only for addresses of the domain that was proven, and never for one below it.
- An answer counts once, for some minutes, for the question and the browser it belongs to. Each has to be signed with SHA-256 or better. Those that a login sends unasked are refused.
- `tests/login.test.ts` tries twelve forged answers, among them a changed one, a wrapped one and one for another program.

## Good to know

- **Not tried yet with a real login service.** It was tested against a stand-in that speaks SAML and OpenID Connect, not against Microsoft, Google or Okta themselves. Try it with yours before you promise it to a company, and tell us in an issue how it went.
- Whoever loses their account at work can't sign in again, but who is signed in stays so for up to 30 days. Take them out of the organization, and what belongs to it is closed to them at once.
- Until a company asks for it, its people can also come in by a code, a passkey or an account elsewhere: an app of yours that asks for a code still gets one. It goes to their address at work.
