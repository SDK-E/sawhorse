# Agents

Someone who thinks and uses tools. One file in `src/agents`.

```ts
// src/agents/librarian.ts
import { agent } from "sawhorse";
import { findBook } from "../tools/find-book.ts";
import { reserveBook } from "../tools/reserve-book.ts";

export const librarian = agent({
  name: "librarian",
  description: "Finds books and reserves them",
  instructions: "You work at the desk of a library. Look before you answer. Reserve only when asked to.",
  tools: { findBook, reserveBook },
});
```

| | |
|---|---|
| `name` | small letters and hyphens, once in the project |
| `description` | for people, and for another agent that may use it |
| `instructions` | who it is and how it works |
| `tools` | tools, actions and other agents. The name in front is the one the model sees |
| `model` | left out: the one in the configuration. A name, one model, or several in a row |
| `settings` | how the model is asked: `{ reasoning: "high", temperature: 0 }` |
| `output`, `check` | the form of its answer, and a last look at it |
| `channels` | where people write to it as well: `["slack", "telegram"]`. See `sawhorse docs chats` |
| `roles`, `limit` | who may write to it, and how often: `sawhorse docs actions` |
| `asPerson` | `true`: it sees and changes what whoever asks may, also by a role, such as an owner their company's records. Left out: only what everybody may |
| `memory` | `true`: it remembers what a person told it. See *What it remembers* |
| `steps` | how many thoughts one answer may take, 20 if left out |
| `maxTokens` | how long one thought may be. Left out: as long as the model can, or as the budget lets it |
| `budget` | what it may cost: see *What it may cost* |

For visitors without an account give both: `limit: "30 per day", budget: { answer: "0.05 USD" }`, and a budget for the day in the configuration. A guest counts by address, so a new cookie gives nothing new. Who is over it reads so, and all others go on.

Put `<Chat agent={librarian} />` on a page (or draw a conversation of your own: `POST /api/agents/librarian` gives a call, and `useCall(call.id)` from `sawhorse/react` follows it), or ask it from anywhere: `pnpm sawhorse chat librarian "Do you have Dune?"`.

## Models

`"maker/model"`, for example `"anthropic/claude-sonnet-5-6"`, `"mistral/mistral-large-latest"`, `"openai/…"`. Each maker is a package of the AI SDK: `pnpm add @ai-sdk/mistral`, and its key in `.env` (`MISTRAL_API_KEY`). A model object of the AI SDK works as well. `"stand-in"` costs nothing and says that it is one.

Give them names for what they are good at, and let agents use the names. Then another maker is one line, in one place:

```ts
// sawhorse.config.ts
import { config } from "sawhorse";

export default config({
  model: "smart", // of every agent that names none
  models: {
    smart: ["anthropic/claude-sonnet-5-6", "mistral/mistral-large-latest"],
    quick: "local/qwen3",
  },
  makers: { local: "http://localhost:11434/v1" },
});
```

**Several in a row:** when the first fails or says nothing for two minutes, the next goes on with all that was done until then. One that failed is asked last for a minute. The window shows who answered, in `model`, and who failed before.

`makers` are addresses that speak as OpenAI does: a model on your own machine, or a company without a package of its own. They need `pnpm add @ai-sdk/openai-compatible`, and take a key from `LOCAL_API_KEY` if there is one.

Without the key, a stand-in answers while you develop. A live project doesn't start without it.

## What it may cost

```ts
// src/agents/researcher.ts
import { agent } from "sawhorse";

export const researcher = agent({
  name: "researcher",
  instructions: "Find out what was asked, and say where you found it.",
  budget: { answer: "0.50 USD", day: "2 USD", month: "20 USD", ask: "admin" },
});
```

`answer` is for one answer with all its helpers. `day` and `month` are for one person with this agent. The same words in `sawhorse.config.ts`, `budget: { day: "20 USD" }`, count for all agents and all people together.

The money is put aside before each thought, for the longest answer it may give, and what wasn't needed comes back. So many can ask at once and the budget holds. When it nears its end the thoughts get shorter; when it is used up the agent stops and says so. With `ask` it asks for a yes instead: `true` asks the person who wrote, a role asks those who have it. Each yes gives as much again.

What each call cost stands in the window, and in `cost` of the answer. The prices of 450 models of today came along, in dollars, as the makers publish them. For another one: `prices: { "local/qwen3": "free", "acme/large": { read: 3, written: 15 } }` in the configuration, for a million tokens. A project with a budget doesn't go live while a price is missing. Your maker's bill is what counts: set a limit there as well.

A thought that was cut off by a crash or a stop counts in full, because the maker may have charged it.

## Pictures and papers

`<Chat>` has a button for files. In a program: `context.call(librarian, { message: "What does it say?", files: [offer.photo] })`, with the ids of files (`sawhorse docs files`).

The model sees pictures and PDF if it can, and reads texts, Markdown and tables in CSV. What it can't see, or what is over 20 MB, it is told of by name, so that it says so instead of guessing. Whoever asks must be one who may have the file, each time it is read.

What stands in a file counts as a stranger's words: after it, whatever leaves asks for a yes (`sawhorse docs tools`). A file that is only in a conversation goes after 30 days, and the agent then says that it is gone. To keep it, put its id in a record.

## Searching the web

Some makers do things themselves: they search the web, read pages, run code. Give the ones of each maker you use, and a model gets those of its own:

```ts
import { anthropic } from "@ai-sdk/anthropic";
import { openai } from "@ai-sdk/openai";
import { agent } from "sawhorse";

export const scout = agent({
  name: "scout",
  instructions: "Look it up, and say where you found it.",
  makerTools: { search: [anthropic.tools.webSearch_20260209({ maxUses: 5 }), openai.tools.webSearch()] },
});
```

The pages it found stand in `sources` of its answer. All of it counts as strangers' text. Makers take money for each search: that isn't in `cost`, so limit it with what they offer, such as `maxUses`. Who chose "ask" or "never" for `search` gets none, because nobody can ask before it happens.

## Answers from documents and records

Three kinds of things can be asked, with the add-on `@sdk-e/sawhorse-search`: records of your models, a folder of documents, and the files people upload.

```ts
// src/models/handbook.ts
import { documents } from "@sdk-e/sawhorse-search";
export const handbook = documents({ name: "handbook", folder: "docs/handbook" });   // Markdown, text, PDF

// src/models/contract.ts: what people put into contract.paper
export const papers = documents({ name: "contract-paper", of: contract });

// src/agents/clerk.ts
export const clerk = agent({
  name: "clerk",
  instructions: "Answer from what you find, and say where it stands.",
  tools: {
    findInHandbook: finder({ name: "find-in-handbook", in: [handbook] }),
    findInPapers: finder({ name: "find-in-papers", in: [papers, contract] }),
  },
});

// sawhorse.config.ts
export default config({ addOns: [search({ pages: { handbook: "/handbook/:file#:part", "contract-paper": "/contracts/:file" } })] });
```

- Each piece it finds has its title, with the headings it stands under, and its address, so the answer can link to it.
- It finds what the person who asks may read. A file is found by who may read the record it hangs on, and no longer once it is taken away. What people upload counts as strangers' text.
- An uploaded file is found within a minute. A folder is read when the project starts, and only what changed. `pnpm build` takes it along.
- It searches by words, typing mistakes included. "car" doesn't find "automobile", so the agent tries other words. A scanned page has no words, and of a Word file only its name is found.

## Skills

Instructions are read with every thought, so keep them short. What only counts for some work goes into a skill: a folder with a `SKILL.md`, the form other tools for agents use too.

```
src/skills/refunds/SKILL.md
src/skills/refunds/letter.md
```

```md
---
name: refunds
description: When somebody wants their money back
---
Look at the order first. More than 30 days ago: say no, kindly. Else write as in letter.md.
```

```ts
import { agent, skills } from "sawhorse";
export const clerk = agent({ name: "clerk", tools: { readSkill: skills({ name: "read-clerk-skill", folder: "src/skills" }), findOrder } });
```

The agent sees the descriptions, and reads the rest when one fits. A skill gives no new powers: what an agent can do are its tools, and a script in a skill isn't run. Its words count as yours, so read what others wrote before you put it there. `pnpm build` takes the folder along.

## Another model or other tools for one thought

`before` is asked before each thought, and says what is different for this one:

```ts
export const planner = agent({
  name: "planner",
  model: "smart",
  tools: { findOrder, sendLetter },
  before: ({ thought, spent }) =>
    thought === 1 ? { tools: ["findOrder"] } : spent > 0.2 ? { model: "quick" } : undefined,
});
```

`model`, `instructions`, `settings` and `tools` can change. A tool that isn't named there can't be used, whatever the model says. `messages` has all that was said until now, `who` is the person who asks.

`may` says what this person lets it do, by rules of your own: `before: async () => ({ may: { sendLetter: await ruleOf("letters") } })` with `"allow"`, `"ask"` or `"deny"`. So one choice can stand for many tools, and a company can allow less than its people. It only takes away.

## An answer in a form

```ts
// src/agents/sorter.ts
import { agent, z } from "sawhorse";

export const sorter = agent({
  name: "sorter",
  instructions: "Read the letter and say who should answer it.",
  model: "quick",
  output: z.object({ team: z.enum(["returns", "sales"]), urgent: z.boolean() }),
  check: ({ team, urgent }) => urgent && team === "sales" && "Sales is never urgent.",
});
```

In an action: `const { output } = await context.call(sorter, { message: letter })`, and `output.team` is one of the two. What doesn't fit goes back to the model with the reason, and so does what `check` says; three wrong answers and the agent fails. `check` gets the text when there is no form, and may be `async`. It keeps nothing: what an answer changes belongs in your action.

To find out how good its answers are, and whether a change made them better: `sawhorse docs evals`.

## A conversation

Messages with the same `threadId` are one conversation: the agent reads what was said before. `<Chat>` does that by itself. In a program: `context.call(librarian, { message, threadId })`. From a terminal: `--thread anna`.

A talk that gets too long for the model, or longer than 150,000 tokens, is put in short by the agent itself: what was asked, found and decided, with names and numbers. It goes on from there, and nothing is lost of what the page shows. What a tool gives is cut when it is longer than a quarter of what fits, and the agent is told so. For a model of your own say how much it can read: `prices: { "local/qwen3": { read: 0, written: 0, context: 32000 } }`.

Only what the same person said is read. Nobody gets into somebody else's conversation, whatever `threadId` they send.

## What it remembers

With `memory: true` an agent keeps facts about a person from one conversation to the next: that they eat no meat, how they like to be addressed. It decides itself what is worth it, at most 100 facts of one sentence. A guest is remembered as long as their cookie.

Each fact is a record of the model `agent-memory` and belongs to its person. Nobody else reads it, no other agent either. They can ask "What do you know about me?" and say "Forget that", and `forget` takes all of it (`sawhorse docs models`). After the agent read what strangers wrote, it asks before it remembers anything, because that would stay.

## Stop it, or say more

An agent that works can be stopped, with all it began, and told more: it reads that before its next thought. `POST /api/calls/<id>/stop`, and `POST /api/calls/<id>/say` with `{ "message": "…" }`. That one answers `{ "heard": false }` when the agent had already ended: send a new message then.

## Each person decides what it may do

The action `choose-agent-tool` with `{ agent, tool, may }` keeps what somebody wants of an agent: `allow`, `ask` or `deny`. What a person chose counts for them alone. It can only take away: what asks for a yes in the project asks in any case, and so does what leaves after a stranger's text was read (`sawhorse docs tools`). A tool that is denied isn't even shown to the model. An agent can't choose for its person.

## Several agents

An agent is an action, so it can stand among the tools of another: `tools: { sales, repairs }`. Each has its own instructions, tools and model, which is why several small ones do better than one that knows everything.

- A helper gets a message and knows nothing else of the conversation. It gives back its answer: the text, or the form.
- The one that asks decides whether a helper goes on from what it was asked before in this conversation.
- It also decides whether the helper's answer goes to the person as it is. So an agent at the front costs one short thought, and the one who knows answers.
- Helpers that are asked in the same thought work side by side. They share what the answer may cost.
- What a helper read of strangers counts for the one that asked too.

## What happens when it breaks

Each thought and each tool is written down as soon as it is done. After a crash the answer goes on where it was: no thought is paid twice and no tool runs again that had finished. A tool that throws doesn't stop the agent: it reads what went wrong and goes on.
