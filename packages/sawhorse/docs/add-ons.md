# Add-ons

A package that adds to a project: a payment company, a map, a way to reach people. Anybody can write one and publish it, there is nothing to ask for.

## Use one

```
pnpm add @you/map
```

```ts
// sawhorse.config.ts
import { config } from "sawhorse";
import { map } from "@you/map";

export default config({ addOns: [map()] });
```

That is all. Its tools, models and addresses are there, its tables are made, and `pnpm sawhorse doctor` says which settings it needs.

These exist: a map for search engines and feeds (`sawhorse docs seo`), files of Excel and CSV, out and in (`sawhorse docs spreadsheets`), charts (`sawhorse docs charts`), text that people format (`sawhorse docs editor`), papers as PDF (`sawhorse docs pdf`), keys for what calls by itself, such as a sensor or a till (`sawhorse docs record-keys`), codes that a camera reads (`sawhorse docs qr-codes`), calendars people follow (`sawhorse docs calendar-feeds`), the public holidays of each country (`sawhorse docs holidays`), maps (`sawhorse docs maps`), people who speak to an agent (`sawhorse docs voice`), a closed room where agents run code (`sawhorse docs sandbox`), a browser for agents (`sawhorse docs browser`), one search over everything, by words and by meaning (`sawhorse docs search`), forms kept free of robots (`sawhorse docs no-robots`), errors and measures sent to where you look (`sawhorse docs telemetry`), other programs told what happens (`sawhorse docs outgoing-webhooks`), chats such as Slack and Telegram (`sawhorse docs chats`), mails that people write to the project (`sawhorse docs incoming-mail`), pages for people's accounts (`sawhorse docs accounts`), companies that sign in with their own login (`sawhorse docs company-login`), signing in to other programs with this project (`sawhorse docs identity`), and pages for whoever runs the project (`sawhorse docs admin`).

## Write one

An add-on is a function that gives a name and `begin`. This one brings a tool, a kind of field and an address:

```ts
// index.ts
import { SawhorseError, tool, z, type AddOn } from "sawhorse";

/** For a field: `where: mapField()`. */
export const mapField = () => z.string().meta({ kind: "map" });

export const map = ({ zoom = 14 } = {}): AddOn => ({
  name: "map",
  settings: ["MAP_KEY"],
  react: "@you/map/react",
  begin: () => {
    const ask = async (path: string) => {
      const answer = await fetch(`https://maps.example/${path}?key=${process.env.MAP_KEY}`);
      if (!answer.ok) throw new SawhorseError("unavailable", `The map said ${answer.status}.`);
      return answer;
    };
    const findPlace = tool({
      name: "find-place",
      description: "Where an address is",
      inputSchema: z.object({ address: z.string() }),
      execute: async ({ address }) => (await ask(`find/${encodeURIComponent(address)}`)).json(),
    });
    return {
      things: [findPlace],
      // A picture of the map: /api/map/52.5,13.4. The key stays here.
      answer: (request) => ask(`${zoom}/${new URL(request.url).pathname.split("/").at(-1)}.png`),
    };
  },
});
```

|                 |                                                                                                                                                                                                   |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`          | its own, short. Its addresses begin with it                                                                                                                                                       |
| `settings`      | what must stand in `.env` before it goes live. Without it the live project doesn't start and says so                                                                                              |
| `maxSize`       | the most its addresses take at once, in bytes. Left out: 1 MB. `Infinity` when it counts by itself |
| `channels`      | where people write to agents through it: `["slack"]`                                                                                                                                              |
| `react`         | the module with its parts for pages, below                                                                                                                                                        |
| `pages`         | addresses and the module that draws each, below                                                                                                                                                   |
| `framed`        | `true`: its pages stand in the project's own frame, `src/pages/layout.tsx`                                                                                                                        |
| `words`         | the folder with its sentences in other languages, `fr.json` and so on: `join(import.meta.dirname, "../words")`. On its pages `const say = useSay()` from `sawhorse/react`, then `say("Your map")` |
| `auth({ url })` | plugins of Better Auth that add to signing in. It is called when the first person signs in, so load them there: `auth: async () => [(await import("./plugin.ts")).mine()]`                        |
| `asks(request, { machine, address })` | says who sent a request where signing in can't, `{ who, agent, actions: [] }`, or nothing. Every request passes here, so look at a header first and ask the database last |
| `begin(here)`   | runs when the project starts, and in development after each change. Open what costs something when it is first needed, not here                                                                 |

What `begin` gives back, all of it optional:

|                            |                                                                                                                                                                                                                                         |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `things`                   | models, actions, tools, jobs, listeners, workflows, webhooks: as they would lie in the folders. Give their names a beginning of yours, `map-place`, so that they don't meet those of a project                                          |
| `answer(request, whoAsks)` | answers `/api/<name>` and all below it, for every method, with the body unread. Nothing was asked before: no cookie, no key. `await whoAsks()` gives `{ who }`, a guest as `"guest:…"`, and throws when guests may not come in. It refuses the key of a program, see below. Give nothing back, and the project answers as if you weren't there: for an address of the project that you only look at first |
| `serves`                   | where it answers too, outside of `/api/<name>`: `["/robots.txt", "/maps/:place"]` |
| `ready()`                  | runs when the tables are there                                                                                                                                                                                                          |
| `end()`                    | runs before the program stops, to send what is left. It has three seconds |

**Keys of programs.** A person makes a key for some things only, so your address is closed to keys until you say what one has to be for: `await whoAsks("list-place")` lets in a key that may read places. Take the name of a model with `list-` before it, or of an action: those are what a person can choose when they make a key. Several names: one of them is enough, and `actions` beside `who` says which the key has. People and guests come in as before.

What it gets in `here`:

|                               |                                                                                                                          |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `name` `url`                  | what the project is called and where it stands                                                                           |
| `machine`                     | `machine.read({ who }, () => garden.list())` reads as somebody, `machine.start(action, input, { who })` starts something |
| `things()`                    | all there is in the project now, each with its `kind`, `name` and `made`                                                 |
| `shown(thing)`                | what a page may know of one: its title and its fields, for a form or a table                                             |
| `pages()`                     | the project's own pages, each with its `path`, `/orders/:id`, and its `languages` |
| `emailOf(who)` `having(role)` | the mail address of a person, all with a role                                                                            |
| `fits(by, model, id, rules)` | whether somebody fits one of these rules for a record that they see: `await fits(await whoAsks(), order, id, order.write)` |
| `show`                        | only there in development: call it with what would leave, and send nothing                                             |

## Listen in

Whoever measures, counts or writes down elsewhere hears what happens over [Node's own channels](https://nodejs.org/api/diagnostics_channel.html). Nothing has to be switched on, and as long as nobody listens it costs nothing.

```ts
import { subscribe, tracingChannel } from "node:diagnostics_channel";

tracingChannel("sawhorse:call").subscribe({
  asyncEnd: (told) => count((told as { name: string }).name),
});
subscribe("sawhorse:error", (told) => tellSomebody(told));
```

| | |
|---|---|
| `sawhorse:request` | begin and end of each request: `method`, `path`, and at the end `status` |
| `sawhorse:call` | begin and end of each action, job, listener, workflow and agent: `id`, `parent`, `name`, `kind`, `tries`, and at the end `how` (`done`, `failed`, `queued` for once more) and the `error` |
| `sawhorse:error` | each error nobody was meant to read: `error`, `where` |

None of them says who it was or what was in it. `path` is the address without what stands behind a `?`, so a record's id can be in it.

## A way to reach people

Bring a way, and `notify` uses it before mail for everybody who has an address there:

```ts
// text-messages.ts
import type { AddOn, Way } from "sawhorse";

export const textMessages = (
  send: (to: string, text: string, key: string) => Promise<void>,
): AddOn => ({
  name: "text-messages",
  begin: () => {
    const sms: Way = {
      kind: "way",
      name: "sms",
      execute: ({ to = "", title, key }) => send(to, title, key),
    };
    return { things: [sms] };
  },
});
```

In development it isn't called: what would leave is shown. `execute` gives `false` when nobody is at this address any more: then it is forgotten, and a mail goes. What it throws is tried again, with the same `key`.

An address counts once somebody proved that it is theirs, by a code you sent there for example. Then write it down, in `answer` or wherever you hear of it:

```ts
const connected = things().find(({ name }) => name === "connected-address")!.made as Action;
await machine.start(connected, { channel: "sms", to: "+33612345678" }, { who });
```

## A kind of field of its own

What the module in `react` exports as `fields` draws them, in every form and every table:

```tsx
// react.tsx
import { Button, type FieldKind } from "sawhorse/react";
import { useState } from "react";

const small = (where: unknown) => <img src={`/api/map/${where}`} alt={String(where)} width={80} />;

export const fields: Record<string, FieldKind> = {
  map: {
    show: ({ value }) => (value ? small(value) : null),
    form: function MapField({ field, value, error, onChange }) {
      const [trouble, setTrouble] = useState("");
      const here = () =>
        navigator.geolocation.getCurrentPosition(
          ({ coords }) => onChange(`${coords.latitude},${coords.longitude}`),
          ({ message }) => setTrouble(message),
        );
      return (
        <div>
          <Button variant="ghost" onPress={here} status={error ?? trouble}>
            {field.label}: where I am
          </Button>
          {value ? small(value) : null}
        </div>
      );
    },
  },
};
```

`onChange` also takes a promise: the form waits for it before it is sent. Other parts, `export const BigMap = …`, a page imports by name from `@you/map/react`.

A project does the same without a package: `<FieldKinds value={{ map: { form, show } }}>` from `sawhorse/react` around a page. It adds to those the add-ons brought.

## Something to do first

An answer that refuses may say what has to be done first, and the page does it by itself. Throw `new SawhorseError("map.agree", "Say yes to the terms first.", { status: 428, details })` in your `answer`, for an address of the project that stands in `serves`. The module in `react` says what follows:

```tsx
import { secondTry } from "sawhorse/react";

secondTry["map.agree"] = async (details) =>
  (await agreed(details)) ? { "x-agreed": "yes" } : undefined;
```

What it gives are headers. The same form, button or message goes out again with them, once; your `answer` sees them and gives nothing back. Without them the refusal is shown.

## Pages of its own

`pages: { "/map": "@you/map/page", "/map/:place": "@you/map/page" }` beside `name`. The module gives a page as those in `src/pages` do, and gets `params`:

```tsx
// page.tsx
import { Page } from "sawhorse/react";

export default function MapPage({ params }: { params: { place?: string } }) {
  return <Page title="Map">{params.place}</Page>;
}
```

A browser loads it only at its address. A page of the project at the same address comes first. A page protects nothing, everybody can open its code: the rights stand in the models and actions it asks, and in your `answer`.

A page for things it doesn't know, such as every model of a project, asks your `answer` for `things().map(shown)`. What it gets fits `ActionForm` and `Table`; `Value` draws a single field, and `Approval` what waits for a yes.

A thing with `page: { label, href }` puts that page in the admin's menu.

## Its models on a page

A page may say `import { place } from "@you/map"` and `useList(place)`. A browser must not get your server's code for that, so the package has a second door, which only browsers take:

```json
"exports": {
  ".": { "types": "./dist/index.d.ts", "browser": "./dist/browser.js", "default": "./dist/index.js" }
}
```

`browser.js` gives the same names, each as what `shown(thing)` says of it and nothing more:

```js
export const place = {
  kind: "model",
  name: "map-place",
  title: "Place",
  fields: [{ name: "name", label: "Name", type: "text" }],
};
```

Write it with a script that begins the add-on and prints `shown` for each of its things, and let a test compare the two, so that it never falls behind.

## Try it, then publish it

Begin inside a project: `import { map } from "./src/map/index.ts"` in the configuration, and `react: "/src/map/react.tsx"`. When it works, move the folder out and give it this `package.json`:

```json
{
  "name": "@you/map",
  "version": "1.0.0",
  "type": "module",
  "keywords": ["sawhorse-add-on"],
  "exports": { ".": "./dist/index.js", "./react": "./dist/react.js" },
  "files": ["dist"],
  "peerDependencies": { "sawhorse": "*", "react": ">=19" }
}
```

`sawhorse` stands under `peerDependencies` and never under `dependencies`: there must be one of it in a project. With two, what one begins the other doesn't see; the project says so when it starts. `pnpm publish` sends it where your packages go.

A built server is a few files without `node_modules`. A package that is partly a native program, or that reads files which lie beside it (letters, WebAssembly), can't become a part of them. Name it, and `sawhorse build` copies it as it is, with all it depends on:

```json
"sawhorse": { "whole": ["canvas"] }
```

Does your add-on start a program of its own, or a thread? Build it as a file of its own, with a name nobody else has, and name that too: `"beside": ["dist/map-worker.js"]`. It lies beside the server then, where `new URL("./map-worker.js", import.meta.url)` finds it, as it does in development. And what has to be installed on the computer itself, as a package of Debian, comes into the Dockerfile with `"system": ["chromium"]`.

The same line in the `package.json` of a project does it for a package that only this project uses.
