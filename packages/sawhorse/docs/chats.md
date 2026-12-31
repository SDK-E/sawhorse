# Chats

An agent answers in Slack, Telegram and other chats, and people are told things there.

```
pnpm add @sdk-e/sawhorse-chats @chat-adapter/telegram
```

```ts
// sawhorse.config.ts
import { chats } from "@sdk-e/sawhorse-chats";
import { config } from "sawhorse";

export default config({
  addOns: [chats({ telegram: () => import("@chat-adapter/telegram") })],
});
```

```ts
// src/agents/clerk.ts
import { agent } from "sawhorse";

export const clerk = agent({
  name: "clerk",
  instructions: "You lend tools to the street. Be short.",
  channels: ["telegram"],
});
```

It answers there as it does on a page, with the same tools. Before what needs a yes it asks in the conversation, with two buttons, and only who asked may press.

## Who is who

Whoever writes is a guest until they connect their account. This button gives them a code to send there, once:

```tsx
// src/pages/inbox.tsx
import { NotificationSettings, Page } from "sawhorse/react";

export default function Mine() {
  return (
    <Page title="Inbox">
      <NotificationSettings chats={{ telegram: "Telegram" }} />
    </Page>
  );
}
```

From then on they are the same person in both places, what they said as a guest is theirs, and `notify` tells them things there first. Who blocks the agent gets mails again.

## What each chat needs

A chat needs an address on the internet, so it begins to work once the project is live. Until then nothing leaves, and one writes to the agent on a page or in the window. `pnpm sawhorse doctor` says which settings are missing.

| | In `.env` | There |
|---|---|---|
| Slack | `SLACK_BOT_TOKEN`, `SLACK_SIGNING_SECRET` | at api.slack.com/apps: the address `https://your-address/api/chats/slack` under Event Subscriptions and under Interactivity; the events `app_mention`, `message.im` and `message.channels`; the scopes `chat:write`, `im:write`, `im:history`, `channels:history`, `app_mentions:read` and `users:read` |
| Telegram | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET_TOKEN` (any long word) | @BotFather gives the token. Once: `curl "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/setWebhook" -d url=https://your-address/api/chats/telegram -d secret_token=$TELEGRAM_WEBHOOK_SECRET_TOKEN` |

Several stand beside each other: `chats({ slack: () => import("@chat-adapter/slack"), telegram: … })`. Discord, Teams, WhatsApp and others have a package with the same form of name, `@chat-adapter/discord`. We tried Slack and Telegram.

## What to know

A message is written down before the chat hears that we have it, and answered once, also after a crash. A chat has no key against repeats: when a program dies in the very moment of sending, an answer may come twice.
