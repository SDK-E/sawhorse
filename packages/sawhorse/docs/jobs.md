# Jobs, workflows and webhooks

Four kinds, each with its folder. Jobs, listeners and webhooks run as the project, not as a person: they see every record. A workflow runs as whoever started it. Each run is in the record and in the window like any other call, is tried again when you say so with `retries`, and goes on after a crash.

## At a time

```ts
// src/jobs/overdue-tools.ts
import { job } from "sawhorse";
import { gardenTool } from "../models/garden-tool.ts";

export const overdueTools = job({
  name: "overdue-tools",
  schedule: "every weekday at 8:00",
  execute: () => gardenTool.count({ out: true }),
});
```

`"every day at 8:00"`, `"every monday and friday at 9:30"`, `"every 10 minutes"`, `"every hour"`, or five fields as cron has them. The clock is that of the project, `timeZone: "Europe/Paris"` in `sawhorse.config.ts`, and without it UTC. A job can have a `timeZone` of its own. In the night the clocks go forward, a job in the missing hour runs once, as soon as that hour is over: 2:30 becomes 3:00. In the night they go back, a job in the doubled hour runs once, the first time. `"every 10 minutes"` and `"every hour"` just go on. Each time is done once, also when several programs serve the project. If nothing ran at that time, it is made up for once, and that may be on another day: `due` says for which moment it runs, so take the day from it, `execute: (_, { due }) => localDate(due)`, and not from `today()`. Otherwise a list for the morning that was missed yesterday goes out twice today. If the last one is still at work, this one is left out. `pnpm sawhorse run overdue-tools` does it now.

## For many records

To write many records at once, import or insert in bulk, take `createMany` or `putMany`: `sawhorse docs models`. This here is for work that each record needs.

One call for each record, and not a loop: `calls` begins them all. One that fails is tried again by itself and keeps none of the others waiting, and after a crash only those go on that weren't done.

```ts
// src/jobs/remind-everybody.ts
import { job } from "sawhorse";
import { remind } from "../actions/remind.ts";
import { loan } from "../models/loan.ts";

export const remindEverybody = job({
  name: "remind-everybody",
  schedule: "every day at 8:00",
  execute: async (_, { read, calls }) => {
    const late = await read(async () => {
      const all = await loan.all({ back: null });
      return all.map(({ id }) => id);
    });
    const made = await calls(late.map((id) => ({ action: remind, input: { id }, key: id })));
    return { reminded: made.filter((one) => !(one instanceof Error)).length };
  },
});
```

`read` keeps what was read, so that the job goes on with the same records after a crash. `calls` gives what each call gave, in the same order, and in place of a failed one its error. In a loop with `await`, the first record that throws ends the job, and all after it wait for the next time.

## Before or after a date

```ts
// src/jobs/visit-tomorrow.ts
import { notify, reminder } from "sawhorse";
import { visit } from "../models/visit.ts";

export const visitTomorrow = reminder({
  name: "visit-tomorrow",
  model: visit,
  date: "starts",
  before: ["1 day", "1 hour"],
  where: { isCancelled: false },
  execute: ({ record, when }) => notify(record.owner, { title: `Your visit is in ${when}` }),
});
```

It runs once for each record and each length of time, at the minute. When the date moves, it moves along; when the record no longer fits `where` or is gone, nothing happens. `after: "3 days"` is for what comes afterwards, such as asking how it was, and with neither of them it runs at the time itself. A field that is only a date needs an hour, by the clock of the project: `at: "9:00"`. What was already over when somebody made the record isn't made up for. Lengths are `minutes`, `hours`, `days` and `weeks`.

With a new `before`, `after` or `at` in a release, all that is still to come moves to the new time. To see one go out, `travel("2 days")` in a test moves the clock: `sawhorse docs tests`. Live, make a record that is due in a few minutes.

## After a change

```ts
// src/listeners/tool-is-back.ts
import { listener } from "sawhorse";
import { gardenTool } from "../models/garden-tool.ts";

export const toolIsBack = listener({
  name: "tool-is-back",
  on: gardenTool.changed("out"),
  execute: ({ record, before, by }) =>
    before?.out && !record.out ? `${record.name} is back, thanks to ${by}` : "still out",
});
```

`on` is `created()`, `changed()`, `changed("field")` or `removed()` of a model, or a list of them. It is told once for each change, whoever made it, after the change was saved. What it changes itself it isn't told.

## Over days

A workflow is an action nobody waits for: a button or a program gets its number and can look later. Inside, `step` keeps what was done, `sleep` waits for days, `approval` waits for a person. What you read or write before a `sleep` or an `approval` goes in a step: `await step("loan", () => loan.get(id))`. Else it stops there, and who began it hears nothing of it: the call has the reason, in the window while you develop.

```ts
// src/workflows/buy-tool.ts
import { workflow, z } from "sawhorse";
import { gardenTool } from "../models/garden-tool.ts";

export const buyTool = workflow({
  name: "buy-tool",
  description: "Buys a tool the street wishes for, once somebody said yes",
  inputSchema: z.object({ name: z.string(), price: z.number() }),
  execute: async ({ name, price }, { approval, sleep }) => {
    if (!(await approval("buy", { name, price }))) return "not bought";
    await sleep("delivery", 3 * 24 * 60 * 60 * 1000);
    return gardenTool.create({ name });
  },
});
```

## When a company calls

A payment company, a shop or a code host tells you what happened by calling an address of yours. That is a webhook: `POST /api/webhooks/<name>`. Write that address into their settings.

```ts
// src/webhooks/tool-shipped.ts
import { createHmac, timingSafeEqual } from "node:crypto";
import { webhook, z } from "sawhorse";
import { gardenTool } from "../models/garden-tool.ts";

export const toolShipped = webhook({
  name: "tool-shipped",
  inputSchema: z.object({ tool: z.string(), status: z.string() }),
  verify: ({ body, headers }) => {
    const signed = createHmac("sha256", process.env.SHOP_SECRET!).update(body).digest();
    const given = Buffer.from(headers.get("x-signature") ?? "", "hex");
    return given.length === signed.length && timingSafeEqual(given, signed);
  },
  execute: ({ tool, status }) => (status === "arrived" ? gardenTool.create({ name: tool }) : null),
});
```

`verify` says whether it is really them: how they sign is in their documentation, and `body` is the text exactly as it came. Without a yes nothing happens and they get 403. The company hears "yes" as soon as it is written down, before `execute` runs, so nothing is lost in a crash. The same body sent twice runs once. JSON and forms are both read.

`verify` may look in the models, as the project, and `input` is what the letter says. So each sender can have a secret of its own: `const { secret } = await sensor.get(input.sensor)`.

## When you call a company

Customers who want to hear of what happens at an address of their own: `sawhorse docs outgoing-webhooks` has it ready made. What follows is for a company that you call yourself.

What leaves is a tool, begun with `start`: nobody waits for it, and it only goes when all the rest is saved.

```ts
// src/tools/tell-shop.ts
import { tool, z } from "sawhorse";

export const tellShop = tool({
  name: "tell-shop",
  description: "Tells the shop that a tool is back",
  retries: 5,
  inputSchema: z.object({ url: z.url(), tool: z.string() }),
  execute: async ({ url, ...news }, { key, signal }) => {
    const headers = { "content-type": "application/json", "idempotency-key": key };
    const answer = await fetch(url, { method: "POST", signal, headers, body: JSON.stringify(news) });
    if (!answer.ok) throw new Error(`The shop answered ${answer.status}`);
  },
});
```

What throws is tried again, each time after a longer wait. After a crash nobody knows whether it left, so it goes once more: with the same `key`, by which the other side knows it. Does the other side not look at the key, as with most mails? Then write `effect: "send"`, and after a crash a person is asked first.

## From your own code

`start` begins an action or a workflow from inside another one and doesn't wait. A third argument is the moment: `start(buyTool, { name: "Saw", price: 20 }, new Date("2027-01-04"))`. It is saved together with everything else: when the action that called it fails, it never begins.

With a `key` it begins once, whoever says it again within 30 days. So many changes make one mail: each says the same, and only the first begins it.

```ts
const day = today("Europe/Paris");
const inAnHour = new Date(Date.now() + 60 * 60_000);
await start(mailSummary, { who, day }, { key: `summary ${who} ${day}`, at: inAnHour });
```
