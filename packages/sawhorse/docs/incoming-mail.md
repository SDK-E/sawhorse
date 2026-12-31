# Incoming mail

People write a mail to the project, and it becomes a record. You say what to make of it: a ticket, an order, an answer in a talk.

```
pnpm add @sdk-e/sawhorse-incoming-mail
```

```ts
// sawhorse.config.ts
import { incomingMail } from "@sdk-e/sawhorse-incoming-mail";
import { config } from "sawhorse";

export default config({ addOns: [incomingMail()] });
```

```ts
// src/listeners/mail-came.ts
import { receivedMail } from "@sdk-e/sawhorse-incoming-mail";
import { listener } from "sawhorse";
import { wish } from "../models/wish.ts";

export const mailCame = listener({
  name: "mail-came",
  on: receivedMail.created(),
  execute: ({ record: { kind, subject, text, replyTo } }) =>
    kind === "person" ? wish.create({ title: subject, text, email: replyTo }) : "nobody wrote this",
});
```

While you develop, hand one over: `curl --data-binary @mail.eml localhost:3000/api/incoming-mail`. Most mail programs save a mail as such a file.

## Where they come from

One of these, or both:

- **A mailbox of its own.** `INCOMING_MAILBOX=imaps://user:password@mail.example` in `.env`. It is emptied every minute. A mail that was kept moves to the folder `Taken` there and goes after 30 days, one that nobody could read to `Unreadable`. While the project stands still, mails wait in the mailbox. In a password, `@` is `%40`.
- **A mail server that hands them over.** `POST https://your-address/api/incoming-mail`, the whole mail as it is, with `Authorization: Bearer` and what stands in `INCOMING_MAIL_KEY`. `?to=` says for whom it came, if the server knows. It hears 200 once the mail is kept, and else tries again.

A mail company that calls you in a form of its own: a webhook, and in its `execute` `await takeMail(raw)`.

## What is in one

| | |
|---|---|
| `kind` | who wrote it: `person`; `automatic`, such as out of office and no-reply; `bounce`, a mail of yours that didn't arrive; `list`, a newsletter; `spam`, says the mail server; `own`, you sent it yourself; `unreadable` |
| `from` `name` `replyTo` | what stands on it. Answer to `replyTo` |
| `proved` | your own mail server confirmed the house that `from` names |
| `to` | all addresses it was for. First the one it came in by |
| `subject` `text` `whole` | `text` is what is new, without the mail it answers and without the signature. `whole` is all |
| `number` `answers` | its own number, and those of the mails it answers |
| `failed` | of a bounce: `to`, `forGood`, `why`, and `number` and `replyTo` of what you had sent |
| `left` | files that weren't kept, by name: programs |

What was attached: `receivedFile.list({ where: { mail: record.id } })`. Put its `file` in a `field.file()` of yours, and whoever may read that record may have it.

Only the project reads these records. After 30 days they go, with the files you didn't take: `incomingMail({ days: 7 })`.

## Three rules

- **Answer only a `person`.** A machine that answers a machine never stops. When your answer goes by itself, also count: at most a few to one address in a day.
- **A letter is no proof.** Anybody can write any name on it. A mail may ask for something; it never changes a setting, an address or a payment by itself.
- **An answer finds its way by its address.** Give each talk one of its own, which nobody can guess, and take it from `to`:

```ts
await notify({ email }, { title: "Your saw is ready", url, sender: "Tool library", replyTo: `loans+${key}@in.example` });
```

Never go by the subject: two people write "Question" on the same day.
