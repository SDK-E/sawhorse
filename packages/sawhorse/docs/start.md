# Start

From an empty folder to a project that runs, and where everything goes. To build something step by step, read `sawhorse docs first-project`.

```
pnpm dlx github:SDK-E/sawhorse my-app
cd my-app
pnpm dev                 # the page: http://localhost:3000, the window: http://localhost:3000/_dev
```

The packages aren't on npm yet: the first line brings them from the releases on GitHub, and they lie in your project, in `vendor/`. Commit them with your project. An add-on is added as its page says, `pnpm add …`, and comes from there too.

It asks what you are building. `--template` says it beforehand, and each of them is a small project that works, to change into yours:

| `--template` | What is there |
|---|---|
| `web` | people sign in, suggest ideas and vote, everybody sees it at once, and one role decides |
| `agent` | an agent with tools and a list, a chat beside the list, and a yes before something is removed |
| `api` | actions for other programs, keys that people make themselves, and a page that describes all of it |
| `site` | pages and notes in Markdown, and a form to write to you |
| `empty` | the folders, to build it step by step |

All but `empty` have a first test in `tests/`: `pnpm test`. In `web` and `agent`, `pnpm sawhorse seed` puts something on the page to look at.

No account, no key and no database are needed. The data is in `.sawhorse/data`, and a stand-in answers in place of a model. It picks a tool by the words you use, so tools can be tried. Put a key in `.env` and the real model answers, without a restart.

## Where things go

| Folder | What is in it | Read |
|---|---|---|
| `src/agents` | who thinks and uses tools | `sawhorse docs agents` |
| `src/tools` | what only an agent can do | `sawhorse docs tools` |
| `src/actions` | what a page or another program can do, and an agent too | `sawhorse docs actions` |
| `src/models` | what the project remembers | `sawhorse docs models` |
| `src/pages` | what people see; the path is the address | `sawhorse docs pages` |
| `src/jobs`, `src/listeners`, `src/workflows`, `src/webhooks` | what happens by itself: at a time, after a change, over days, when a company calls | `sawhorse docs jobs` |
| `sawhorse.config.ts` | the one configuration | below |

The page `/sign-in` is there from the start: `sawhorse docs sign-in`. The pages at `/account` come with one line in the configuration: `sawhorse docs accounts`. `notify` tells people something by mail, in an inbox, on their phone or in a chat: `sawhorse docs messages`.

Put a file in its folder and it works. Nothing is registered. `pnpm sawhorse list` shows all that was found. A file that brings nothing the framework knows stops it, with the file and the repair.

Everything on the server comes from `"sawhorse"`, everything in a page from `"sawhorse/react"`. Write imports of your own files with their ending: `../models/task.ts`.

## Configuration

```ts
// sawhorse.config.ts
import { config } from "sawhorse";

export default config({
  name: "my-app",
  model: "anthropic/claude-sonnet-5-6", // of every agent that names none. More than one: sawhorse docs agents
  timeZone: "Europe/Paris", // where the project lives: its jobs and days go by that clock
  port: 3000,
});
```

All of it can be left out. Settings that differ from one machine to the next are in `.env`: `ANTHROPIC_API_KEY`, `DATABASE_URL`, `PORT`. What is set outside wins over the file. A page can only read settings that begin with `PUBLIC_`, as `import.meta.env.PUBLIC_…`.

## The usual round

1. `pnpm sawhorse make tool find-book` writes a file that works. Change it. `make list book` writes a model, and a page to add, change and remove.
2. `pnpm sawhorse run find-book '{"text":"Dune"}'` does it once.
3. Give it to an agent: `tools: { findBook }`.
4. `pnpm sawhorse chat planner "Find the book Dune"` shows what the agent does with it.
5. `pnpm check`, `pnpm test` and `pnpm build`.
