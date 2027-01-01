# no-robots

Forms that guests send, kept free of robots. The browser works for a moment when somebody presses the button: no puzzle, no cookie, no other company that watches. An add-on for `sawhorse`.

    pnpm add @sdk-e/sawhorse-no-robots

    // sawhorse.config.ts
    import { noRobots } from "@sdk-e/sawhorse-no-robots";
    import { contactUs } from "./src/actions/contact-us.ts";

    addOns: [noRobots({ forms: [contactUs] })],

- `forms` are the actions that guests send, and agents they may write to. Nothing changes in the action or on the page: `ActionForm`, `useAction` and `Chat` do it by themselves.
- Whoever signed in isn't asked, and neither is a program with a key.
- It takes a laptop about a third of a second, an older phone two. What was done counts once, for that form, within five minutes.
- When guests send more than `usual` of one form in ten minutes, 100 if left out, the work grows with it, up to sixteen times.
- Whoever sends the form without the page gets 428 `no_robots.work`.
- It stops programs that send forms by the thousand. It doesn't stop a real browser that a program drives, or people who are paid for it. So also set a `limit` on the action, `"5 per hour"`, and let somebody read what comes in.
- A page needs `https://` for it. `localhost` is fine.

All of it: `pnpm sawhorse docs no-robots`.
