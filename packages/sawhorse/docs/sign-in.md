# Sign-in

It is there without a line of code: the page `/sign-in` asks for a mail address, sends a code, and who types it is signed in. Until then somebody is a guest, by a cookie nobody can guess. A guest who signs in keeps what they did. While you develop, the mails are shown in the terminal and in the window.

`who` is the same text everywhere: in an action, a tool, a job, and after a crash. A guest is `guest:…`, somebody signed in is their number, in an organization `number@organization`. The rules of a model ask for it by themselves: `sawhorse docs models`.

## Before it goes live

```ts
// sawhorse.config.ts
import { config } from "sawhorse";

export default config({
  mail: {
    from: "Workshop <hello@workshop.example>",
    provider: (mail) =>
      fetch("https://api.your-mail-company.example/send", {
        method: "POST",
        headers: { authorization: `Bearer ${process.env.MAIL_KEY}`, "content-type": "application/json" },
        body: JSON.stringify(mail), // { from, to, subject, text }, some with html and headers
      }),
  },
  auth: {
    providers: ["google"],                        // a button. GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env
    roles: { admin: ["ana@workshop.example"] },   // who has a role from the beginning
    organizations: true,                          // people open companies, clubs, teams, and invite others
    apiKeys: true,                                // people make keys for other programs
    guests: false,                                // nobody gets in without signing in
    only: ["@school.example", "bo@home.example"], // who may sign in. Left out: everybody
    names: true,                                  // who has no name yet is asked for one after the code
  },
});
```

With a mail server it is one line: `provider: smtp(process.env.SMTP_URL ?? "")`, `smtp` from `"sawhorse"`.

`apiKeys` are for a program that acts for a person. A sensor, a till or a customer's server gets a key of its own: `sawhorse docs record-keys`.

An organization may have 10,000 members and as many open invitations, and one person sends 50 invitations an hour. Yours are other numbers? `organizations: { members: 500, invitesPerHour: 300 }`.

Whoever runs the project may set the roles: `admin: (process.env.ADMINS ?? "").split(",")`.

**Who may sign in: members only, or people you invited.** `only` takes addresses, or everybody of a place with `"@school.example"`. Where the members are records of yours, it is a question, and it sees every record: `only: async (email) => Boolean(await member.first({ email }))`, so whoever may add a member lets somebody in. It is asked at every visit: who is taken off is signed out, and their keys stop. The page tells a stranger the same as a member, or anybody could find out who is in; the mail they get says it, in place of a code. Whoever has the role `admin` from the beginning must be on it too.

Take only what you need. Google, GitHub, Microsoft and thirty more work by their name; the way back you write there is `https://your-address/api/auth/callback/google`. `more: { … }` takes anything else that [Better Auth](https://better-auth.com/docs) can do. Set `APP_URL=https://your-address` when the project stands behind another server.

## Who may do what

```ts
export const closeWorkshop = action({
  name: "close-workshop",
  roles: ["admin"],          // ["user"] is everybody who signed in. Left out: guests too
  execute: …
});
```

`needsApproval: "admin"` lets anybody ask, and somebody with that role says yes: `<Waiting />` on a page shows what waits, with the buttons. For a page of your own `GET /api/calls?waiting` gives the questions one may answer, `POST /api/calls/<id>/answer` with `{ "yes": true }` answers. Roles are asked for again before each run and each save, so whoever loses one loses it at once, also in the middle of something long.

An admin gives and takes roles: `POST /api/auth/admin/set-role` with `{ "userId", "role": ["user", "keeper"] }`. In an organization people are `organization:owner`, `organization:admin` or `organization:member`.

## Who somebody is

`who` and the `owner` of a record are only a number. Inside `execute`, `people` says who that is:

```ts
import { action, people } from "sawhorse";
import { loan } from "../models/loan.ts";

export const whoIsLate = action({
  name: "who-is-late",
  roles: ["keeper"],
  effect: "read",
  execute: async () => {
    const late = await loan.list({ where: { late: true } });
    const all = await people(late.map(({ owner }) => owner)); // [{ id, name, email, roles, image, organization }]
    return late.map((one) => ({ ...one, by: all.find(({ id }) => id === one.owner)?.name }));
  },
});
```

`people(who)` gives a list of one, `(await people(who))[0]?.name`, with `organization: { id, name, image }` for somebody who works in one, `people({ role: "keeper" })` all with a role, and `people({ email })` whoever has this mail address: alone, and once more for each organization they work in. Who gave no name is called by the mail address, and a guest isn't found. It doesn't ask who wants to know: give on only what they may see. For a list that has to be live, or a file that must still say it in years, write the name into the record when you make it.

**An agent has less than its person.** It works in their name and is written down beside them. What only a role may do, it can't do alone: it asks its person first. With `asPerson: true` it sees what their roles let them see, never more. It never says yes to anything.

## Something grave

```ts
export const closeWorkshop = action({
  name: "close-workshop",
  roles: ["admin"],
  fresh: true,               // only within ten minutes of signing in
  execute: …
});
```

Whoever signed in longer ago is asked to do it once more, in a sheet on top of the page, and then the press goes through by itself. Nothing is lost that was typed. So nobody closes the workshop at a screen somebody left open. An agent can't do it alone: it asks its person first, and that yes wants a fresh sign-in too. A key may do it when it names it.

**A passkey** is signing in with a finger, a face or the lock of the device, without a code. It belongs to one address for good, so once the project is live it needs `APP_URL`, and after a move to another address people have to make new ones. `passkeys: false` turns them off.

## On a page

`useUser()` from `"sawhorse/react"` says who is signed in: undefined until it is known, null for a guest. `user.roles` has the same words as `roles` of an action: `{user?.roles.includes("admin") && <Button …>}` shows a button to admins only. That is for what is seen. Who may do it is decided by the action, each time.

Our page `/sign-in` stands alone, without the menu and the look of your `layout.tsx`. To have it inside, make it a page of yours, in one line:

```tsx
// src/pages/sign-in.tsx
export { default } from "sawhorse/sign-in";
```

Anything else in that file takes the place of our page.

On a page of your own: `canPasskey()` in `useEffect` says whether this browser knows them, then `await signInByPasskey()` in a press and `location.assign("/")`, both from `"sawhorse/react"`. `addPasskey("My phone")` from `"@sdk-e/sawhorse-accounts/react"` keeps a new one.

The pages where people change their name, add a passkey, make keys and invite others are an add-on: `sawhorse docs accounts`. A project without pages of its own takes it too: then `/sign-in` and `/account/keys` are all the pages it has.

## How often

A code can be asked for ten times an hour for one address, and typed wrong three times. While you develop there is no limit.

## In a test

`await person("ana@workshop.example", "admin")` is signed in with that role: `sawhorse docs tests`. For a test that drives a browser on `pnpm dev`, `signIn("http://localhost:3000", "ana@workshop.example", "admin")` from `"sawhorse/test"` does the same there, and gives a function that asks addresses as this person.
