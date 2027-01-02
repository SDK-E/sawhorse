# Your first project

A dinner where everybody brings something: a list, a form, an agent that helps, a yes from a person, a job in the morning, and the whole of it on a server. About twenty minutes, and 85 lines are yours, a test among them.

You need Node 26 and pnpm. No account, no key, no database.

## 1. Begin

```sh
pnpm dlx github:SDK-E/sawhorse dinner --template empty
cd dinner
pnpm dev
```

Open `http://localhost:3000`. There is no page yet, so the window stands there: what is in your project, by folder, and what happens in it. Your first page takes its place, and the window stays at `http://localhost:3000/_dev`.

Keep it open beside your editor. Whatever you add shows up there, with a form to try it, and every call with its steps and how long each took.

## 2. Remember something

A model says what your project remembers. Write this file, and save:

```ts
// src/models/dish.ts
import { field, model } from "sawhorse";

export const dish = model({
  name: "dish",
  description: "What somebody brings to the dinner",
  fields: {
    what: field.text().min(2).max(40),
    course: field.choice("starter", "main", "dessert"),
    serves: field.number().int().min(1).max(20).default(6),
  },
  read: "everybody",
});
```

The table is there already. `read: "everybody"` lets every guest see all dishes. Changing one is left to whoever brought it, because you said nothing else, and PostgreSQL itself holds to that.

## 3. Let people do something

A page only reads. What can be done is an action:

```ts
// src/actions/bring-dish.ts
import { action } from "sawhorse";
import { dish } from "../models/dish.ts";

export const bringDish = action({
  name: "bring-dish",
  description: "Puts a dish on the table",
  inputSchema: dish.pick("what", "course", "serves"),
  limit: "30 per hour",
  execute: dish.create,
});
```

Try it from the terminal:

```sh
pnpm sawhorse run bring-dish '{"what":"Tomato soup","course":"starter"}'
```

And once with something wrong in it:

```sh
pnpm sawhorse run bring-dish '{"what":"Tomato soup","course":"breakfast"}'
```

It is refused, with the field and the reason. A page, another program and an agent hear the same.

## 4. Show it

```tsx
// src/pages/index.tsx
import { ActionForm, Page, Table, useList } from "sawhorse/react";
import { bringDish } from "../actions/bring-dish.ts";
import { dish } from "../models/dish.ts";

export default function Dinner() {
  return (
    <Page title="Dinner on Saturday">
      <Table of={useList(dish)} title="On the table" />
      <ActionForm action={bringDish} label="Bring it" />
    </Page>
  );
}
```

Open `http://localhost:3000` in two windows beside each other, and bring a dish in one of them. It appears in both.

The page imports the action, and still the browser never gets what is in `execute`: only its name and its fields.

## 5. Give it to an agent

This tool only an agent can use, and it asks a person first:

```ts
// src/tools/order-bread.ts
import { tool, z } from "sawhorse";

export const orderBread = tool({
  name: "order-bread",
  description: "Orders loaves of bread at the bakery",
  inputSchema: z.object({ loaves: z.number().int().min(1).max(10) }),
  effect: "send",
  needsApproval: true,
  execute: ({ loaves }) => ({ ordered: loaves }),
});
```

The agent gets that tool, the action from before, and the list:

```ts
// src/agents/host.ts
import { agent } from "sawhorse";
import { bringDish } from "../actions/bring-dish.ts";
import { dish } from "../models/dish.ts";
import { orderBread } from "../tools/order-bread.ts";

export const host = agent({
  name: "host",
  description: "Knows what is on the table",
  instructions: "You help guests plan a dinner. Look at the table before you suggest anything.",
  tools: { bringDish, orderBread, seeTable: dish.tools.list },
  limit: "30 per hour",
});
```

Talk to it. As long as there is no key, a stand-in answers: it picks a tool by the words you use, so everything can be tried.

```sh
pnpm sawhorse chat host "Order 4 loaves of bread"
```

It asks you before it orders. Say yes, and it goes on. On a page, `<Chat agent={host} />` shows the same question with two buttons. In a real project the answer may come days later, and the server may have been started again in between.

## 6. Take something back

Every call is written down with what it changed. So one line is enough for this:

```ts
// src/actions/take-back.ts
import { action, undo, z } from "sawhorse";

export const takeBack = action({
  name: "take-back",
  description: "Takes back what a call changed, by its number",
  inputSchema: z.object({ call: z.string() }),
  execute: ({ call }) => undo(call),
});
```

The number is the `id` in the answer of an action, and `--json` shows it in the terminal:

```sh
pnpm sawhorse run bring-dish '{"what":"Plum tart","course":"dessert"}' --json
pnpm sawhorse run take-back '{"call":"…"}'
```

It works for what you did yourself and for what the agent did for you, unless somebody changed the same dish since.

## 7. Let something happen by itself

```ts
// src/jobs/what-is-missing.ts
import { job } from "sawhorse";
import { dish } from "../models/dish.ts";

const COURSES = ["starter", "main", "dessert"] as const;

export const whatIsMissing = job({
  name: "what-is-missing",
  schedule: "every saturday at 9:00",
  execute: async () => {
    const missing = [];
    for (const course of COURSES) if ((await dish.count({ course })) === 0) missing.push(course);
    return { missing };
  },
});
```

It runs once each Saturday, however many servers you have. Nine o'clock is that of UTC, until `sawhorse.config.ts` says where the project lives: `timeZone: "Europe/Paris"`. To tell somebody what is missing, use `notify`: `sawhorse docs messages`.

## 8. Make sure it stays that way

A test asks as people do, each with their own rights, on a database that begins empty:

```ts
// tests/dinner.test.ts
import { expect, test } from "vitest";
import { person } from "sawhorse/test";
import { bringDish } from "../src/actions/bring-dish.ts";
import { dish } from "../src/models/dish.ts";

test("everybody sees the soup, and only its cook takes it away", async () => {
  const ana = await person("ana@dinner.example");
  const bo = await person("bo@dinner.example");
  const { id } = await ana.run(bringDish, { what: "Tomato soup", course: "starter", serves: 6 });

  expect(await bo.run(() => dish.count())).toBe(1);
  await expect(bo.run(() => dish.remove(id))).rejects.toThrow();
  await ana.run(() => dish.remove(id));
});
```

```sh
pnpm test
```

Agents, mails and jobs that wait for days can be tried the same way: `sawhorse docs tests`.

## 9. Put it on a server

```sh
pnpm check
pnpm test
pnpm sawhorse ship root@203.0.113.7 shop.example
```

`check` reads your types. `ship` needs a server with Docker that you reach with `ssh`, and a name that leads to it. It says what is missing, builds, and makes the rest there: a PostgreSQL, the certificate, a copy of the data each night. The next time, `pnpm sawhorse ship` is enough. If a new version doesn't start, the one before goes on.

No server yet? To try the built project here, with the data in a folder and the stand-in in place of a model:

```sh
pnpm build
DATABASE_URL=file:data MODEL=stand-in PORT=4000 node dist/server.js
```

Other ways to run it, and all settings: `sawhorse docs live`.

## Where to go from here

- Who may do what, and signing in: `sawhorse docs sign-in`.
- Pages for whoever runs it, without writing any: `sawhorse docs admin`.
- Pages for the account of each person: `sawhorse docs accounts`.
- What takes days and waits for people: `sawhorse docs jobs`.
- Let Claude or ChatGPT use your actions: `sawhorse docs programs`.
