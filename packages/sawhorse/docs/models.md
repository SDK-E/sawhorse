# Models

What the project remembers. One file in `src/models`, and there is a table, its rights, its history, a live list and tools for agents.

```ts
// src/models/garden-tool.ts
import { field, model } from "sawhorse";

export const gardenTool = model({
  name: "garden-tool",
  description: "Something neighbours lend each other",
  fields: {
    name: field.text().min(2),
    price: field.money().optional(),
    out: field.boolean(), // false unless you say so
    kind: field.choice("hand", "motor").default("hand"),
  },
  read: "everybody",
  write: ["own", "role:keeper"],
  unique: ["name"],
});
```

```ts
// src/actions/garden-tools.ts
import { gardenTool } from "../models/garden-tool.ts";

export const { create: addTool, change: changeTool, remove: removeTool } = gardenTool.tools;
```

```tsx
// src/pages/tools.tsx
import { ActionForm, Page, Table, useList } from "sawhorse/react";
import { addTool, changeTool, removeTool } from "../actions/garden-tools.ts";
import { gardenTool } from "../models/garden-tool.ts";

export default function Tools() {
  return (
    <Page title="Free tools">
      <Table of={useList(gardenTool, { where: { out: false }, order: "name" })} actions={[changeTool, removeTool]} />
      <ActionForm action={addTool} />
    </Page>
  );
}
```

That is all of it: people add, change and remove, and the list changes by itself for everybody. `pnpm sawhorse make list garden-tool` writes these three files.

A page only reads. To write, it needs what stands in `src/actions`. What a model can do by itself is handed on there in one line, and only what you name can be reached. The fields say what is taken, `write` says who may. For anything more, such as fewer fields, a limit, a price that you work out or a message to somebody, write an action:

```ts
// src/actions/lend-tool.ts
import { action, z } from "sawhorse";
import { gardenTool } from "../models/garden-tool.ts";

export const lendTool = action({
  name: "lend-tool",
  description: "Marks a tool as lent",
  roles: ["keeper"],
  limit: "20 per hour",
  inputSchema: z.object({ id: z.string() }),
  execute: ({ id }) => gardenTool.change(id, { out: true }, { out: false }),
});
```

## Fields

`text` `longText` `number` `money` `boolean` `date` ("2026-12-31") `time` ("2026-12-31T18:00:00.000Z": any form with a zone is taken, and always this one comes back, so two equal times are equal texts) `clock` ("17:30") `color` ("#0a7d4f") `position` (`{ latitude: 48.8584, longitude: 2.2945 }`) `choice("a", "b")` `list(field.text())` `person` `file` `image` `link(gardenTool)`. Files: `sawhorse docs files`.

A group is `z.object({ opens: field.clock() })`, and `list` takes one too: a form draws both, with lines to add, move and take out.

`money("EUR")` knows its currency: no half cents are kept, and pages show "€12.50". Where each record has its own, name the field that says it: `currency: field.choice("EUR", "JPY"), price: field.money("currency")`.

Each is a Zod type: `.optional()`, `.default(…)`, `.min(…)`. `.meta({ title: "Price per day" })` is what people read; left out, it comes from the name. A yes or no is false unless somebody says yes. With `.optional()` it is empty until somebody answers, and `where: { helped: null }` finds those. Every record also has `id`, `owner` (who made it) and `created`.

## In an action or a tool

| | |
|---|---|
| `create(values)` | gives the record |
| `put(values)` | makes it, or changes the one that is the same by `unique`. What you don't name stays as it was. For what is sent twice or counted anew each night |
| `createMany([…])` `putMany([…])` | the same for many at once, such as the lines of a file you import or what was measured. All of them or none, and it gives how many. The first that is wrong is named: `reading 621: warmth: …`. Ten times as fast as one by one |
| `get(id, { with })` | the record, or the error `not_found`: also for one this person may not see |
| `list({ where, with, order, limit, skip })` | the newest first, or as `order` says: `"name"`, `"-issued"` for the largest first. A choice goes by the alphabet of its values. Without a `limit` it gives up to 100; see "Long lists" |
| `each({ where, with })` | everything, one record after the other, for work on many: `for await (const tool of gardenTool.each())` |
| `count(where)` | how many |
| `change(id, values, where)` | `null` empties a field |
| `remove(id)` | |

A list that grows to many thousands gets an `index`: what it is found and ordered by, as in `where` and `order`. Then the database reads a page of it straight from there, and doesn't sort all of them each time.

```ts
index: [["place", "-issued"]], // for list({ where: { place }, order: "-issued" })
```

Found by the fields that stand first, ordered by the one after them, `-` for the largest first. `owner` and `created` may stand there too. It is made once the new version runs, while people go on working, and it goes again when the model no longer names it. Each one makes saving a little slower, so add one where a page is slow, not in advance.

Every record has an `owner` too: whoever asked. What you make in `asProject` has none, so only the project finds it again: name one, `create({ …, owner: who })`, with `who` from the context. It works in `where` and in `unique` like a field: `unique: [["game", "owner"]]` is one for each person.

`where: { out: false, kind: ["hand", "motor"], price: { above: 5, below: 20 }, name: { has: "saw" } }`. Comparisons: `not` `above` `below` `from` `to` `has`. All of it has to be true. Where one of several is enough: `where: { out: false, either: [{ name: { has: words } }, { note: { has: words } }] }`.

What lies near a place: `where: { at: { near: here, within: 5 } }` gives what is at most five kilometres from `here`, as the crow flies, for a field `at: field.position()`. Forms and pages with a map: `sawhorse docs maps`.

**Two at once.** `change(id, { out: true }, { out: false })` only happens while it is still in. Of twenty people who press together one gets it, the others get `conflict`. Never read first and write after.

**Long lists.** A list never gives fewer than there are without a word. Are there more than 100 and you named no `limit`, that is an error while you build and in tests, and a clear line in the log once the project is live. Say what you mean:

- `plant.first({ name })` gives the first that fits or `undefined`, and `plant.all({ bed })` all that fit. See `sawhorse docs helpers`.
- `limit: Infinity` brings all: for a sum or a file.
- `each()` goes through everything in pieces of 500, in an order of its own, and holds only one piece at a time: for a nightly job over a hundred thousand.
- `limit: 20` is the first twenty, and nothing more is said. With 100 or above the log still tells you when there were more: `skip` beside it says that you turn pages.

All that an action writes is kept together with its end, or nothing of it. Before a `step` or `call`, put it into a step of its own: `step("take", () => gardenTool.change(…))`.

## Records that belong together

`link` holds the id of another record. When that one goes, this one goes too, or loses the link when it is optional. The form of `remove` says what goes along. Two models that lead to each other, or one that leads to itself, take the name: `field.link("plant").optional()`.

```ts
// src/models/plant.ts
import { field, model } from "sawhorse";
import { bed } from "./bed.ts";

export const plant = model({
  name: "plant",
  fields: { name: field.text(), ripe: field.boolean(), bed: field.link(bed) },
});
```

A `<Table>` shows what a link leads to by its name, and a form lets people pick it. Nothing to do for that. In code, `with` brings it along, in one question to the database:

```ts
await plant.list({ with: { bed: true } });                        // plant.bed?.name
await plant.list({ with: { bed: { with: { garden: true } } } });  // plant.bed?.garden?.name
await bed.list({ with: { plants: plant } });                      // bed.plants[0].name: those that lead here
await bed.list({
  with: {
    ripe: { of: plant, where: { ripe: true }, count: true },      // bed.ripe: 3
    latest: { of: plant, order: "-created", limit: 1 },           // of each bed the newest
    herbs: { of: plant, where: { kind: "herb" }, some: true },    // only beds that have one
  },
});
await plant.list({ where: { bed: { sunny: true } }, order: "bed.name" }); // asked of the bed
```

What comes along is a list like any other: of more than 100 you name the `limit`. `Infinity` brings all; on a page that ends at 1,000 for each record, and above it you get an error. The names on the left are yours. Leads one model to the other by several links, `by: "from"` says which. The same goes in `useList`, and that list also changes when a bed does. Everybody only gets what they may see: a link to a record of somebody else is `undefined`, its fields can't be asked for, and it isn't counted. So write `plant.bed?.name`.

## Never two at the same time

```ts
export const booking = model({
  name: "booking",
  fields: { room: field.link(room), starts: field.time(), ends: field.time(), cancelled: field.boolean() },
  noOverlap: { of: ["starts", "ends"], for: "room", where: { cancelled: false } },
});
```

The database itself holds to it, whoever the other one belongs to and however many ask at once: the first gets the room, the others `conflict` with "That time is taken." One may begin when the other ends. Of two `date`s the last day is taken too, from 3 May to 3 May is one day; `nights: true` leaves it free for the next, as in a hotel. An empty `ends` is open: nobody after. `for` takes several fields, or none.

## Written for good

What two sides signed, or an invoice that was sent, must never change. `forGood: true` makes a model whose records are written once:

```ts
// src/models/signed-paper.ts
import { field, model } from "sawhorse";

export const signedPaper = model({
  name: "signed-paper",
  forGood: true,
  fields: { words: field.longText(), by: field.text(), at: field.time() },
  write: [],
});
```

`create` works, `change` and `remove` answer `conflict`. PostgreSQL holds to it, also against `asProject`, `sql`, `undo`, `forget` and the admin's pages. So what moves on afterwards, such as paid or not, stands in another model that links to it, and nothing that somebody may ask you to forget belongs in here unless the law says to keep it. Taking `forGood` out again is a change of the model like any other.

## Who may

`read` and `write` name who may. One of several is enough, and who may write may read. Left out, it is `"own"`: whoever made it. PostgreSQL itself holds to it, so a forgotten check in your code shows nothing to anybody.

`"own"` `"everybody"` `"signed-in"` `"organization"` (made in the same one) `"role:keeper"` `"with:tool"` (whoever may see what the field `tool` links to) `"key:sensor"` (the key of the sensor this field links to, `sawhorse docs record-keys`) `"when:published"` (that field says yes) `"when:state=open"` (it says this) `"sql:price < 100"`.

Rules in a list of their own only count together. This is read by who made it, and by the others of the organization once it is published:

```ts
read: ["own", ["organization", "when:published"]],
```

Sometimes your code must do more than the person may: whoever borrows a tool changes a record of its owner. `asProject` is for that, and only what is inside it:

```ts
execute: ({ tool }) => asProject(() => gardenTool.change(tool, { out: true }, { out: false })),
```

## Found by a search

`search: true` puts a model into the one search of the project, with all its texts. `search: ["title", "body"]` names those that count, first the one it is called by. The add-on `@sdk-e/sawhorse-search` does the rest: a box for pages, `find` in an action, a tool for agents. Nobody finds what they may not read.

## For agents

`tools: { findTool: gardenTool.tools.list, addTool }`. There are `list`, `get`, `create`, `change` and `remove`. Their names are taken in the whole project, also when you use none of them: `list-garden-tool`, `get-garden-tool`, `create-`, `change-` and `remove-garden-tool`. An action of your own needs another one, such as `edit-garden-tool`. Give an agent only what it needs. It works with the rights of whoever it talks to.

## Taking back

Every change is written down with who began it. `undo(id)` in an action takes back all that a call changed, unless somebody changed the same since. It works for the calls of whoever asks, and for anybody's when an admin asks.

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

The number is the `id` in the answer of an action. Claude and other programs over MCP are told it too.

What went with a removed record comes back with it.

**Counts and sums.** `groups` adds up in the database, in groups of what the records have in common:

```ts
await sale.groups({ by: ["paidOn:month", "kind"], sum: "price" });
// [{ paidOn: "2027-01", kind: "book", count: 12, price: 340.5 }, …]
```

`by` takes fields, and a day or a time with a step: `day`, `week`, `month`, `quarter` or `year`, and for a time `hour` and `minute` too, written `2027-01-31T14` and `2027-01-31T14:05`. The groups stand in the order of `by`, and a field that is empty in all of a group is left out of it. Without `by` there is one group, also when nothing is there: `[{ count: 0, price: 0 }]`. `sum` takes numbers and money, one or a list. `where` is that of a list. A day begins by the clock of the project, or where `zone: "Europe/Paris"` says. `names: true` adds what people call a link. A month in which nothing happened has no group: a chart draws it as nothing.

**The lowest, the average, the highest.** For what was measured, or how prices and waiting times went, take `spread` in place of `sum`:

```ts
await reading.groups({ by: "at:hour", spread: "warmth", where: { at: { from: yesterday } } });
// [{ at: "2027-01-31T14", count: 60, warmth: { lowest: 18.2, average: 21.4, highest: 25.1 } }, …]
```

A group in which the number is empty everywhere leaves it out, so nothing measured is never taken for zero. `<Chart>` draws it as a line with its band: `sawhorse docs charts`.

As everywhere, each person gets the sums of what they may see. Money whose currency stands in a field of its own has to be grouped by that field, so that nobody adds dollars to yen. More than 10,000 groups are an error. On a page it is `useGroups`, and an agent gets `sale.tools.groups`.

**What became of a record.** `plant.history(id)` gives its changes, the newest first: `{ at, by, action, agent, before, after }`. `by` is a person, or `null` for the project itself, and `agent` says who did it in their name. Only who may change a record sees them. On a page it is one line:

```tsx
<History of={plant} id={params.id} who={(by) => names[by ?? ""] ?? "Somebody"} />
```

**Without a history.** What is measured or logged by the thousand takes more than twice the room when each record is written down once more: 50,000 measurements are 7 MB, and their history 17 MB. `history: false` in the model leaves it out. Lists and listeners still hear of every change, but nobody can see who made it: `history(id)` is refused, and so is `undo` of any call that wrote there, as it would take back only half. It is not for money, papers or rights. In a project that runs already, what was written down before stays.

## Forgetting a person

Because every call and change is written down, removing a record isn't enough when somebody wants to be forgotten. `forget(who)` removes their records, and empties all that was said by them or about these records. That something happened stays, so counts still hold. It takes one or a list, and can't be taken back.

```ts
execute: async ({ game }) => {
  const players = await player.list({ where: { game }, limit: 500 });
  await asProject(() => forget(players.map(({ owner }) => owner))); // for others: an admin, or the project
},
```

What must be kept, such as a paid order, gets another owner and loses the name first: `order.change(id, { owner: "shop", name: "" })`.

## When a model changes

Change the file. New models, fields and rules are there at the next start, all or nothing. A field you leave out stays in the database, so nothing is lost by that. What happens to what is stored already, you say in `changes`: on the left a field, on the right what fills it, in the words of PostgreSQL and from the record as it was.

```ts
export const guest = model({
  name: "guest",
  fields: { title: field.text(), price: field.money("EUR"), full: field.text() },
  changes: {
    title: "name", // a new name: all stays
    price: "price::numeric", // another kind
    full: "first || ' ' || last", // a new field, filled from others
    phone: null, // goes for good, also from what was written down about the records
  },
});
```

Each line is done once in every database, so they may stay in the file. Nobody guesses: when one field left and one of the same kind came, and records hold something, it stops and asks which of these it is. So do a new field without `.default(…)` or `changes` where records are, and another kind without a word on how.

**Live**, what can't be taken back doesn't happen by itself. The project doesn't start and says so, and you look first:

```
$ DATABASE_URL=postgres://… pnpm sawhorse migrate
  guest
    ~ price: text becomes money, by price::numeric 214 records hold something there.
    - phone goes for good. 180 records hold something there.
  Nothing was done yet. To do it: migrate --yes
```

From a built project it is `node dist/server.js migrate`. `--json` gives the SQL too. Programs of the version before, that still run, no longer find a field that has a new name: stop them first, or add the new one, fill it, and throw the old one away a version later. Models of add-ons aren't in the list.

## More than that

`sql("select … from garden_tool where …", [values])` gives rows of anything PostgreSQL can do, with the rights of who asks. Tables are named like the model, with `_`; columns like the field, in quotes: `"bothSides"`.

The rules of who may read go first, and that decides which index helps. A comparison with something put together, such as `n.source = 'invoice:' || t.id`, finds none, and with many records it takes minutes. Put it together before, and compare two plain columns: `with wanted as materialized (select 'invoice:' || id as source from …) select … join wanted using (source)`.

Each time a query names a table, PostgreSQL plans its rules anew. Twelve `exists (…)` over tables whose rules look at other tables take a second to plan, for an answer that is there in two milliseconds. So name each table once, and read first what is theirs: `with mine as materialized (select … from membership) select … join mine …`.

Thousands of names go into `column in (select …)`, which looks each one up at once. `column = any(array(select …))` compares them one by one: seconds instead of milliseconds. And a rule of your own that asks who it is writes `(select coalesce(current_setting('…', true), ''))`, with the brackets: then it is read once, not for every row.
