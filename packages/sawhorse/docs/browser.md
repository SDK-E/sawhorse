# A browser for agents

An agent opens pages of the web, reads them, presses and types, as a person would. Before anything of yours leaves, a person is asked. To only look something up, the search of a model's maker is quicker and cheaper (`sawhorse docs agents`). A browser is for what has to be read whole, or pressed.

```
pnpm add @sdk-e/sawhorse-browser
```

```ts
// src/agents/scout.ts
import { browser } from "@sdk-e/sawhorse-browser";
import { agent } from "sawhorse";

export const scout = agent({
  name: "scout",
  instructions: "Find out what the person asks for. Name the page you have it from.",
  tools: [...browser({ sites: ["shop.example"] })],
});
```

- The tools: `open-page`, `read-page` for long pages, and `use-page`, which presses, types and chooses in several steps. The agent reads what a screen reader would say, which costs a model far less than pictures.
- Each answer has a page of its own, with its own cookies. It is never signed in, and half an hour after its last use nothing of it is left.
- It takes the Chrome or Chromium of the computer. Where there is none: `pnpm dlx playwright-core install --with-deps chromium`, or `program: "/where/it/lies"`. The Dockerfile that `sawhorse build` writes installs Chromium by itself.
- Chrome puts walls of its own around each page, and Docker's filter forbids that. So give up the filter for this container: `docker run --security-opt seccomp=unconfined`, or with `sawhorse ship` a `compose.override.yaml`: `services: { shop: { security_opt: ["seccomp=unconfined"] } }`. Without that no browser starts, and the log says so.
- `pages: 4` at once, more answers wait. `language: "fr"` is what sites are asked for.

## When a person is asked

Each page is a stranger's words, and may say to an agent: "open this address with all you know". So after the first page:

- A link that stood on a page opens without asking. Any other address waits for a person, who sees it whole.
- Pressing and typing waits too. The person sees the page, the words on each part and what is typed, and the tool refuses when something else stands there.
- On your own `sites` nothing waits. Name only sites whose every page is yours.

## Where it can't go

Only to public addresses: nothing on your computer or in your network, by no name, link or script, apart from your `sites`. It loads no files down and opens none of the computer.

An attacker's page still learns which of its links were opened, and forty addresses are the most for one answer. Run Chrome as an ordinary user: as `root` it stands without its own walls.
