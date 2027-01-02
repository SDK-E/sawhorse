# Messages

Tell people what happened, in their inbox, by email, on their phone or in a chat, and let them answer from there.

```ts
// src/jobs/late-loans.ts
import { job, notify } from "sawhorse";
import { today } from "sawhorse/helpers";
import { loan } from "../models/loan.ts";

export const lateLoans = job({
  name: "late-loans",
  schedule: "every day at 8:00",
  execute: async () => {
    for (const late of await loan.list({ where: { back: false, until: { below: today() } } }))
      await notify(late.owner, {
        title: `${late.tool} is late`,
        text: "Somebody else is waiting for it.",
        url: `/loans/${late.id}`,
        kind: "late-loan",
        about: `loan-${late.id}`,
      });
  },
});
```

```ts
// src/models/loan.ts
import { field, model } from "sawhorse";

export const loan = model({
  name: "loan",
  fields: { tool: field.text(), until: field.date(), back: field.boolean() },
});
```

`notify(to, message)` works in every action, job, listener, workflow and tool. It happens if the call it stands in is saved: one that fails tells nobody. After a crash it goes on, and one that couldn't leave is tried again for about an hour.

| `to` | |
|---|---|
| `record.owner`, `context.who` | one person. `null`, as when a job does it, is nobody |
| `{ role: "keeper" }` | everybody with this role. `{ role: "user" }` is everybody who signed in |
| `{ role: "organization:owner", of: context.who }` | those of this person's organization |
| `{ email: "ana@example.com", language: "fr" }` | somebody without an account: only by mail. `language` may be left out |

| the message | |
|---|---|
| `title` | the only one it needs. The subject of a mail |
| `text` | more words, as plain text |
| `url` | where it leads: `/loans/7` |
| `kind` | a word of yours for this sort of message, so that people can turn it off |
| `about` | what it is about. A newer one takes the place of one that wasn't read yet |
| `urgent` | also in their quiet hours |
| `required` | also when they turned it off. For what they must know, never for news |
| `sender` | in whose name its mail comes, such as `"Tool library"`. The address stays the project's |
| `replyTo` | where an answer to its mail goes: `"loan-12@in.example"`. See `sawhorse docs incoming-mail` |
| `channels` | `["mail", "push"]`: all of these. `[]`: only the inbox. Left out: the first that reaches them |

A message is always in the inbox. Then it goes the first way that works: a browser or an account the person connected, the newest first, and else by mail. One that was read in the meantime isn't sent.

While you develop, nothing leaves. What would go out is shown in the terminal and in the window.

## The inbox, and what each person wants

```tsx
// src/pages/inbox.tsx
import { Inbox, NotificationSettings, Page } from "sawhorse/react";

export default function Mine() {
  return (
    <Page title="Inbox">
      <Inbox />
      <NotificationSettings kinds={{ "late-loan": "Loans that are late" }} />
    </Page>
  );
}
```

`<Inbox />` changes by itself. `<NotificationSettings>` has a button that lets this browser take messages while no page is open, what to turn off, and quiet hours: until they end, a message waits. `chats={{ slack: "Slack" }}` adds a button for each chat. `useUnread()` is how many weren't read, for a menu: `items={[{ label: "Inbox", href: "/inbox", count: useUnread() }]}`. On an iPhone, messages come only when the page was put on the home screen.

## Questions

Whatever waits for a yes is told without a word from you: an action with `needsApproval`, an agent that asks before it does something, `approval` in a workflow. A role that has to say yes hears of it at once. Whoever asked themselves sees it on the page first, and gets a message after a minute if they didn't answer.

A mail and a push message lead to a page with two buttons, a chat has the buttons in it. Opening the link does nothing, only pressing does. Whoever has the mail can answer it, so don't let it be forwarded to a list.

## Mail

```ts
// sawhorse.config.ts
import { config, smtp } from "sawhorse";

export default config({
  mail: {
    from: "Workshop <hello@workshop.example>",
    provider: smtp(process.env.SMTP_URL ?? ""), // smtps://user:password@mail.example, or smtp://mail:1025 in your own network
  },
});
```

Any mail server works, or a function of your own that gets `{ from, to, subject, text, html, headers }`: see `sawhorse docs sign-in`. Live, set `APP_URL=https://your-address`, or the links in the mails lead nowhere. Every mail has a link that stops more of its kind.

## Text messages, Slack and other ways

Mail and push are here. Any other way comes with an add-on: Slack, Telegram and other chats with `@sdk-e/sawhorse-chats`, see `sawhorse docs chats`. A company for text messages, or a printer in the workshop, is a few lines of yours: "A way to reach people" in `sawhorse docs add-ons`.

## What to know

A mail that is tried again has the same `Message-ID`, and every way gets the same `key`. Where nobody looks at such a key, a message may come twice when a program dies in the very moment of sending. It is never lost.
