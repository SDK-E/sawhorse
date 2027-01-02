<h1 align="center">
  <a href="https://sawhorse.sdk.enterprises"><picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://github.com/SDK-E/sawhorse/raw/main/packages/sawhorse/pictures/name-dark.svg">
    <img src="https://github.com/SDK-E/sawhorse/raw/main/packages/sawhorse/pictures/name.svg" width="440" alt="Sawhorse">
  </picture></a>
</h1>

<p align="center"><b>The full-stack TypeScript framework with AI agents built in</b></p>

<p align="center">
  <a href="https://github.com/SDK-E/sawhorse/releases/latest"><img src="https://img.shields.io/badge/dynamic/json?url=https://github.com/SDK-E/sawhorse/raw/main/packages.json&query=$.sawhorse&label=version&color=1f4bd1" alt="Version"></a>
  <a href="https://sawhorse.sdk.enterprises/docs/start"><img src="https://img.shields.io/badge/node-26-1f4bd1" alt="Node 26"></a>
  <a href="https://github.com/SDK-E/sawhorse/blob/main/LICENSE"><img src="https://img.shields.io/badge/licence-MIT-1f4bd1" alt="MIT licence"></a>
</p>

<a href="https://sawhorse.sdk.enterprises/docs/agents"><img src="https://github.com/SDK-E/sawhorse/raw/main/packages/sawhorse/pictures/asks.webp" alt="On the left the code of a tool that clears a list, with the line needsApproval: true. On the right the agent that wants to use it: I need your yes for this, with the buttons Yes, do it and No"></a>

Sawhorse is a framework for web apps that people and AI agents use together. You write each thing your app can do once, as an action. People get a form for it, other programs get an address, your agent gets a tool, and the same rights hold for all three. It runs on Node.js and PostgreSQL, with pages in React.

[Website](https://sawhorse.sdk.enterprises) · [Build your first project](https://sawhorse.sdk.enterprises/docs/first-project) · [Documentation](https://sawhorse.sdk.enterprises/docs) · [All packages](https://github.com/SDK-E/sawhorse/tree/main/packages)

## Start a project

```sh
pnpm dlx github:SDK-E/sawhorse my-app
cd my-app
pnpm dev
```

You need Node 26 and pnpm. You don't need an account, a key or a database, because the data is kept in your project while you build, and a stand-in answers until you put the key of a model in `.env`.

It asks which starter you want. Choose `agent` and you get this:

<p align="center">
  <a href="https://sawhorse.sdk.enterprises/docs/agents"><img src="https://github.com/SDK-E/sawhorse/raw/main/packages/sawhorse/pictures/agent.gif" width="820" alt="Somebody asks an agent to add two tasks and then to clear the list. The agent asks for a yes before it clears the list."></a>
</p>

> [!NOTE]
> The packages aren't on npm yet. The line above takes them from the [releases](https://github.com/SDK-E/sawhorse/releases) of this repository and puts them into your project, in `vendor/`. Please don't install `sawhorse` from npm, because what you find there under that name isn't ours.

## What you write

A model says what your app remembers.

```ts
// src/models/task.ts
import { field, model } from "sawhorse";

export const task = model({
  name: "task",
  description: "Something to do",
  fields: { title: field.text().min(2).max(120), done: field.boolean() },
});
```

An action says what can be done with it.

```ts
// src/actions/add-task.ts
import { action } from "sawhorse";
import { task } from "../models/task.ts";

export const addTask = action({
  name: "add-task",
  description: "Puts a task on the list",
  inputSchema: task.pick("title"),
  execute: task.create,
});
```

And an agent can use both.

```ts
// src/agents/planner.ts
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

That's all the code. `addTask` is now a form on a page, an address with an OpenAPI description, and a tool for your agent and for Claude or ChatGPT over MCP. Nobody sees a task but the person who made it, and it's PostgreSQL that refuses, so a check you forget doesn't let anybody in.

## What's in the box

| Part | What it does |
| --- | --- |
| [Agents](https://sawhorse.sdk.enterprises/docs/agents) | Tools, memory, documents and a limit in money. An agent [asks a person](https://sawhorse.sdk.enterprises/docs/tools) before it does something serious, and text from strangers can't give it orders. |
| [Pages](https://sawhorse.sdk.enterprises/docs/pages) | React, drawn on the server first. Lists change by themselves when somebody changes a record. |
| [Sign-in](https://sawhorse.sdk.enterprises/docs/sign-in) | A code by mail, a passkey, or Google and thirty others. Roles, organizations and keys for programs. |
| [Jobs and workflows](https://sawhorse.sdk.enterprises/docs/jobs) | On a schedule, after a change, or over several days. They go on after a crash and live in PostgreSQL, so there's no queue to run beside it. |
| [Undo](https://sawhorse.sdk.enterprises/docs/models) | Every change is written down with who made it, and one line takes back all that a call did. |
| [Files](https://sawhorse.sdk.enterprises/docs/files) | Uploads that go on after a lost connection, on disk or on storage that speaks S3. |
| [Messages](https://sawhorse.sdk.enterprises/docs/messages) | By mail, push, an inbox in the app, or in Slack. People choose. |
| [API and MCP](https://sawhorse.sdk.enterprises/docs/programs) | Every action has both, with the same rights as on the page. |
| [Languages](https://sawhorse.sdk.enterprises/docs/languages) | Put a file of words in a folder and the app speaks it. |
| [Helpers](https://sawhorse.sdk.enterprises/docs/helpers) | Lists, dates, money, plurals and more in one call, in the language and the hours of whoever reads. `pnpm sawhorse tidy` finds what you wrote by hand. |
| [Tests](https://sawhorse.sdk.enterprises/docs/tests) | Each test file gets the whole app with a database of its own. |
| [Going live](https://sawhorse.sdk.enterprises/docs/live) | `pnpm sawhorse ship` puts it on a server of yours, with HTTPS and a copy of the data every night. |

While you build, a window at `/_dev` shows every call, and for an agent each thought and tool with the time and the tokens it took.

<p align="center">
  <a href="https://sawhorse.sdk.enterprises"><img src="https://github.com/SDK-E/sawhorse/raw/main/packages/sawhorse/pictures/window.webp" width="820" alt="The window for developers: a list of calls, one of them opened to show two thoughts of an agent and the tool between them on a line of time"></a>
</p>

## Add-ons

<a href="https://sawhorse.sdk.enterprises"><img src="https://github.com/SDK-E/sawhorse/raw/main/packages/sawhorse/pictures/screens.webp" alt="Three screens of an app built with Sawhorse: its admin with a table of ideas, and on a phone the page where people vote for ideas and the page of an account"></a>

The admin and the account page in this picture are add-ons. Install one with `pnpm add @sdk-e/sawhorse-admin` and name it in your configuration, and it makes its pages from the models and actions you already have.

| Add-on | What it does |
| --- | --- |
| [accounts](https://github.com/SDK-E/sawhorse/tree/main/packages/accounts) | Pages where people change their name, passkeys, devices and keys, get a copy of their data or delete their account |
| [admin](https://github.com/SDK-E/sawhorse/tree/main/packages/admin) | Tables and forms for every model, what failed, what waits for a yes, and what your agents cost |
| [calendar-feeds](https://github.com/SDK-E/sawhorse/tree/main/packages/calendar-feeds) | What stands in your app, followed in the calendar app people use every day |
| [charts](https://github.com/SDK-E/sawhorse/tree/main/packages/charts) | Sums of your records as charts: over time, by kind, always up to date |
| [chats](https://github.com/SDK-E/sawhorse/tree/main/packages/chats) | Your agents in Slack, Telegram and other chats |
| [editor](https://github.com/SDK-E/sawhorse/tree/main/packages/editor) | Text that people format as they write: headings, lists, to-do lists, links and tables. Several can write in one text at once |
| [holidays](https://github.com/SDK-E/sawhorse/tree/main/packages/holidays) | The public holidays of more than 200 countries, for deadlines and opening hours |
| [identity](https://github.com/SDK-E/sawhorse/tree/main/packages/identity) | Your app as the login for other programs, by OpenID Connect |
| [incoming-mail](https://github.com/SDK-E/sawhorse/tree/main/packages/incoming-mail) | Mail that people write to your app becomes records |
| [integrations](https://github.com/SDK-E/sawhorse/tree/main/packages/integrations) | Accounts at other services that people connect, for your app to read and write |
| [maps](https://github.com/SDK-E/sawhorse/tree/main/packages/maps) | Maps on pages, a place as a field, and what lies near |
| [meaning](https://github.com/SDK-E/sawhorse/tree/main/packages/meaning) | A small free model in your project that knows what texts mean, for a search that understands |
| [money](https://github.com/SDK-E/sawhorse/tree/main/packages/money) | Payments, subscriptions, refunds and invoices |
| [no-robots](https://github.com/SDK-E/sawhorse/tree/main/packages/no-robots) | Forms anybody may send, kept free of robots without a puzzle |
| [outgoing-webhooks](https://github.com/SDK-E/sawhorse/tree/main/packages/outgoing-webhooks) | Your customers' programs hear what happens in your app: signed, and tried again until it arrives |
| [pdf](https://github.com/SDK-E/sawhorse/tree/main/packages/pdf) | Invoices, tickets and reports as PDF, written like a page |
| [qr-codes](https://github.com/SDK-E/sawhorse/tree/main/packages/qr-codes) | Codes on pages and papers, and read with the camera |
| [record-keys](https://github.com/SDK-E/sawhorse/tree/main/packages/record-keys) | Keys for what calls by itself: a sensor, a till, a customer's server |
| [search](https://github.com/SDK-E/sawhorse/tree/main/packages/search) | One search over everything a person may read, by words and by meaning |
| [seo](https://github.com/SDK-E/sawhorse/tree/main/packages/seo) | A sitemap, `robots.txt` and feeds, made from your pages and models |
| [settings](https://github.com/SDK-E/sawhorse/tree/main/packages/settings) | Settings, texts and switches that an administrator changes while the app runs |
| [spreadsheets](https://github.com/SDK-E/sawhorse/tree/main/packages/spreadsheets) | Any list as an Excel or CSV file, and files that people bring as records, each line checked first |
| [stripe](https://github.com/SDK-E/sawhorse/tree/main/packages/stripe) | Stripe as the company behind the payments of `money` |
| [telemetry](https://github.com/SDK-E/sawhorse/tree/main/packages/telemetry) | Errors sent to Sentry or GlitchTip, and how long everything takes to any OpenTelemetry service |
| [voice](https://github.com/SDK-E/sawhorse/tree/main/packages/voice) | People speak to your agents and hear the answer, in every chat |

Anybody can [write one and publish it](https://sawhorse.sdk.enterprises/docs/add-ons) without asking us.

## Before you build on it

Sawhorse is very young. We wrote the first line on 30 December 2026, AI wrote most of the code, and it changes every day. Until 1.0 a new version may ask you to change something in your project, and `pnpm sawhorse upgrade` tells you what.

Every package has tests that run against a real PostgreSQL. We also killed the program and the database in the middle of thousands of pieces of work, and all of them were finished afterwards. Several projects with nothing in common were built with it by AIs that had only the documentation to go by.

Here is what nobody has tried so far:

- a real AI model, because everything ran with the stand-in and with answers written beforehand
- days or weeks of running
- a real phone in the hand
- many people on live pages at once
- `ship` to a server on the internet (we used a trial server in a container)
- Stripe itself, and the S3 of Amazon or Cloudflare
- a look at its security by somebody from outside

So wait before you hang your business on it. If you try something on this list, please [tell us how it went](https://github.com/SDK-E/sawhorse/issues/new/choose).

And there is one thing no framework can promise. When a program dies after it sent something and before it wrote that down, it sends it again with the same key. Pass that key on, so the other side can tell.

## Get help, or help us

- Something broke, or you miss something? [Open an issue](https://github.com/SDK-E/sawhorse/issues/new/choose).
- You'd like to change the code? [CONTRIBUTING.md](https://github.com/SDK-E/sawhorse/blob/main/CONTRIBUTING.md) says how, and [this map](https://github.com/SDK-E/sawhorse/blob/main/packages/sawhorse/src/README.md) shows where things are.
- You found a security hole? [Tell us in private](https://github.com/SDK-E/sawhorse/security/advisories/new).
- What changed lately is in the [changelog](https://github.com/SDK-E/sawhorse/blob/main/packages/sawhorse/CHANGELOG.md).

## Who makes it

[SDK Enterprises](https://sdk.enterprises), a software company in France. We build our own products on Sawhorse, and everybody may use it under the [MIT licence](https://github.com/SDK-E/sawhorse/blob/main/LICENSE).
