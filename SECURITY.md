# Security

If you found a hole, please [report it in private](https://github.com/SDK-E/sawhorse/security/advisories/new) and don't open an issue or a pull request for it. You need a GitHub account, and only the maintainers can read what you send. Tell us what you did and what you saw.

We'll answer as soon as we can, tell you whether we see it too, and let you know when the repair is out. If you like, we name you in the notice.

Only the newest version gets repairs while Sawhorse is below 1.0. `pnpm sawhorse upgrade` brings it into your project.

## What counts as a hole

- Somebody reads or changes what they have no right to.
- An action that should wait for a person's yes runs without it.
- An agent follows orders it found in a text from a stranger.
- A secret shows up in a browser or in a log.
- A page gets code to run on the server.

What the code of your own project allows is up to you, so that isn't one.

Nobody outside our company has checked the security of Sawhorse yet. If that's your trade, we'd be glad to hear from you.
