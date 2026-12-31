# incoming-mail

Mails that people write to a project come in as records, each once, sorted from what machines send. An add-on for `sawhorse`.

    pnpm add @sdk-e/sawhorse-incoming-mail

    // sawhorse.config.ts
    export default config({ addOns: [incomingMail()] });

    // src/listeners/mail-came.ts
    export const mailCame = listener({
      name: "mail-came",
      on: receivedMail.created(),
      execute: ({ record }) => (record.kind === "person" ? ticket.create({ title: record.subject, text: record.text }) : null),
    });

- Two ways in. `INCOMING_MAILBOX=imaps://user:password@mail.example`: a mailbox of its own, emptied every minute. Or a mail server hands each mail over: `POST /api/incoming-mail`, the mail as it is, with `Authorization: Bearer` and what `INCOMING_MAIL_KEY` says.
- `kind`: `person`, `automatic`, `bounce`, `list`, `spam`, `own`, `unreadable`. Answer only `person`, or two machines write to each other for ever.
- `text` is what is new in it, `whole` all of it. `to[0]` is the address it came in by.
- A name on a letter is no proof. `proved`: your own mail server confirmed the house it comes from. What it asks for is a wish, never an order.
- `receivedFile` holds what was attached. Put its `file` in a record of yours. Programs aren't kept: `left` names them.
- Only the project reads these records, and they go after 30 days. What you made of them stays.
- While one builds, no mailbox is touched: `curl --data-binary @mail.eml localhost:3000/api/incoming-mail`.
- A mail company that calls a webhook: `takeMail(raw)` inside its `execute`.
