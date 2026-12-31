# Sawhorse

A framework for web apps with AI agents inside. Put a file in its folder and it works.

```sh
pnpm dlx github:SDK-E/sawhorse my-app
cd my-app
pnpm dev
```

You need Node 26 and pnpm. No account, no key and no database: the data lies in your project, and a stand-in answers until you put the key of a model in `.env`.

The packages aren't on npm yet. The first line takes them from the [releases](https://github.com/SDK-E/sawhorse/releases) of this repository and puts them into your project, in `vendor/`, half a megabyte in all. Don't install `sawhorse` from npm: what lies there under that name isn't ours.

[Build your first project](https://sawhorse.sdk.enterprises/docs/first-project) · [Read the docs](https://sawhorse.sdk.enterprises/docs)

## What it looks like

```ts
// src/models/task.ts: what is remembered
import { field, model } from "sawhorse";

export const task = model({
  name: "task",
  description: "Something to do",
  fields: { title: field.text().min(2).max(120), done: field.boolean() },
});
```

```ts
// src/actions/add-task.ts: what can be done
import { action } from "sawhorse";
import { task } from "../models/task.ts";

export const addTask = action({
  name: "add-task",
  description: "Puts a task on the list",
  inputSchema: task.pick("title"),
  execute: task.create,
});
```

```ts
// src/agents/planner.ts: who thinks
import { agent } from "sawhorse";
import { addTask } from "../actions/add-task.ts";
import { task } from "../models/task.ts";

export const planner = agent({
  name: "planner",
  description: "Keeps your list with you",
  instructions: "You help one person to keep a list of tasks.",
  tools: { addTask, seeTasks: task.tools.list },
});
```

`addTask` is now a form and a button on a page, an address for other programs, and a tool for your agent and for Claude or ChatGPT over MCP. Each time the same check, the same rights and the same record of what happened. Nobody sees a task but the one who made it, and PostgreSQL itself holds to that.

## What is in it

- **Agents** with tools, memory, documents, a limit in money, and a question to a person before something grave. What strangers wrote gives them no orders.
- **Pages** in React, drawn on the server, with lists that change by themselves.
- **Sign-in** by mail, passkey or another service, with roles, organizations and keys for programs.
- **Work that goes on after a crash**: jobs, workflows that wait for days, webhooks, listeners. All of it lies in PostgreSQL, there is no other service to run.
- **Files, messages** by mail and push, several **languages**, **tests** and sample data.
- **A window** at `/_dev` that shows what happened, step by step, while you build.
- **Going live** on a server of your own with one command: `pnpm sawhorse ship`.

As add-ons: `@sdk-e/sawhorse-admin`, `accounts`, `settings`, `search`, `integrations`, `chats` (Slack, Telegram), `incoming-mail`, `money` and `stripe`.

Read on: [Start](https://github.com/SDK-E/sawhorse/blob/main/packages/sawhorse/docs/start.md) · [Your first project](https://github.com/SDK-E/sawhorse/blob/main/packages/sawhorse/docs/first-project.md), twenty minutes · [All pages](https://github.com/SDK-E/sawhorse/tree/main/packages/sawhorse/docs), which are in your project too: `pnpm sawhorse docs`.

## Before you build on it

Sawhorse is very young. Its first line was written on 30 December 2026, most of its code by AI, and it changes every day. Until 1.0 a new version may ask you to change something; `pnpm sawhorse upgrade` says what.

**Tried:** each part has tests against a real PostgreSQL. Programs and the database were killed in the middle of thousands of pieces of work, and all of them were finished. Projects that have nothing to do with each other were built with it by AIs that had only the documentation.

**Never tried so far:**

- a real AI model: everything ran with the stand-in and with answers written beforehand
- days or weeks of running
- a real phone in the hand
- many people on live pages at once
- `ship` to a server on the internet: only to a trial server in a container
- Stripe itself, and the S3 of Amazon or Cloudflare
- a look at its security by somebody from outside

Something your business hangs on should wait. If you try one of these, [tell us how it went](https://github.com/SDK-E/sawhorse/issues).

One thing no framework can promise: when a program dies between sending something and writing down that it was sent, it is sent again, with the same key. Pass that key on, so the other side recognises it.

## Help

[Change something](https://github.com/SDK-E/sawhorse/blob/main/CONTRIBUTING.md) · [Where things are in the code](https://github.com/SDK-E/sawhorse/blob/main/packages/sawhorse/src/README.md) · [Report a security hole](https://github.com/SDK-E/sawhorse/security/advisories/new) · [What changed](https://github.com/SDK-E/sawhorse/blob/main/packages/sawhorse/CHANGELOG.md)

[MIT licence](https://github.com/SDK-E/sawhorse/blob/main/LICENSE)
