# chats

People write to the agents of a project in Slack, Telegram and other chats, and are told things there. An add-on for `sawhorse`.

    pnpm add @sdk-e/sawhorse-chats @chat-adapter/telegram

    // sawhorse.config.ts
    export default config({ addOns: [chats({ telegram: () => import("@chat-adapter/telegram") })] });

    // src/agents/clerk.ts
    export const clerk = agent({ name: "clerk", channels: ["telegram"], instructions: "You lend tools." });

- The chat calls `https://your-address/api/chats/telegram`. How to set up each: `pnpm sawhorse docs chats`.
- Each entry gives its package, or an adapter you made: `slack: async () => createSlackAdapter({ … })`. It is loaded at the first message.
- Whoever writes is a guest. `<NotificationSettings chats={{ telegram: "Telegram" }} />` gives a code to send there once: from then on they are the same person, and `notify` tells them things there before mail.
- What needs a yes is asked in the conversation, with two buttons.
- The words it says itself: `chats({ … }, { done: "C'est fait." })`.
- While one builds, nothing leaves and nobody listens. Write to the agent on a page.
- A message is answered once, also after a crash. A program that dies in the moment of sending may say it twice.
