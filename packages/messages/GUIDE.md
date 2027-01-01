# messages

Tells people what happened, where they are. A crash loses none.

Projects get this through `sawhorse`. In any action, job, workflow or listener:

    await notify(loan.owner, { title: "Your drill is late", url: `/loans/${loan.id}`, kind: "late-tool" });

- To: a person's id, `{ role: "keeper" }`, or `{ email, language? }` without an account.
- It is always in the inbox. Then it takes the first way that reaches them: browsers and accounts they connected, else mail. `channels: ["mail", "push"]` takes all of these, `[]` none.
- `about: "loan-12"`: a newer one takes the place of one that wasn't read. `urgent`: also in quiet hours. `required`: also when they turned it off. `sender`, `replyTo`: of its mail.
- Nothing goes when the call that says it fails. One that couldn't leave is tried again for an hour, with the same `Message-ID`.
- Whatever waits for a yes (`needsApproval`, `context.approval`) is told by itself, and answered from the push message, a chat or the page of the mail.
- A page: `<Inbox />`, `<NotificationSettings kinds={{ "late-tool": "Late tools" }} chats={{ slack: "Slack" }} />`, `useUnread()`.

Alone:

    const messages = await createMessages({ machine, name: "Workshop", url: "https://workshop.example", mail: (mail) => send(mail), emailOf, having });
    await machine.apply([...messages.models, ...messages.actions]);   // and give them to `find`
    await messages.handler(request);                                  // everything under /api/messages/

- `mail: smtp("smtps://user:password@mail.example")` with a `from` for any mail server.
- `ways: () => [sms]`: any other way to reach people, named after its channel. It gives `false` when nobody is there any more:

      const sms: Way = { kind: "way", name: "sms", execute: ({ to, title, url, key }) => send(to, title, url, key) };

  Who has an address: `connect-notifications` gives a code, and whoever hears it there starts `connected-address`. A question that began in a conversation is asked in it.
- Whoever has the link of a mail may stop mails like it, or answer its question. Opening it does nothing.
- A program that dies in the moment of sending may send again, with the same `key`.
