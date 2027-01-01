# Search

One box that finds everything a person may read, by its words or by what it means. It runs on your PostgreSQL alone.

```
pnpm add @sdk-e/sawhorse-search
```

```ts
// sawhorse.config.ts
import { search } from "@sdk-e/sawhorse-search";
import { config } from "sawhorse";

export default config({
  addOns: [search({ pages: { recipe: "/recipes/:id" } })],
});
```

`pages` says where somebody lands who presses on what was found.

## What is found

```ts
// src/models/recipe.ts
import { field, model } from "sawhorse";

export const recipe = model({
  name: "recipe",
  read: "everybody",
  fields: { title: field.text(), steps: field.longText() },
  search: true,
});
```

`search: true` takes all texts of the model. A list takes only these fields, its title first: `search: ["title"]`. A change counts at once, and nobody finds what they may not read.

## The box

```tsx
// src/pages/find.tsx
import { SearchBox } from "@sdk-e/sawhorse-search/react";
import { Page } from "sawhorse/react";

export default function Find() {
  return (
    <Page title="Find a recipe">
      <SearchBox in={["recipe"]} />
    </Page>
  );
}
```

Accents, capitals, a typing mistake and a last word half typed don't matter. Without `in` it looks through all models that have `search`.

## In your code

```ts
import { find } from "@sdk-e/sawhorse-search";

const found = await find("red lantern", { in: [recipe], limit: 10 });
```

Each has its `model`, `id`, `title`, the place in its `text` that fits, and its `address`. All words have to fit; with `any: true` one is enough, as for a question.

## Documents

```ts
// src/models/handbook.ts
import { documents } from "@sdk-e/sawhorse-search";

export const handbook = documents({ name: "handbook", folder: "docs/handbook" });
```

Markdown, text and PDF, cut into pieces, each found by itself. `documents({ name: "contract-paper", of: contract })` takes the files that people upload to a model instead. Those are found within a minute.

## For an agent

```ts
// src/agents/helper.ts
import { finder } from "@sdk-e/sawhorse-search";
import { agent } from "sawhorse";
import { handbook } from "../models/handbook.ts";

export const findInHandbook = finder({ name: "find-in-handbook", in: [handbook] });

export const helper = agent({
  name: "helper",
  description: "Answers questions about how we work.",
  instructions: "Look in the handbook before you answer, and say where it stands.",
  tools: { findInHandbook },
});
```

It finds only what the person it talks to may read.

## By meaning

Words alone miss much: somebody types "how do I get my money back", and the page is called "Returns and refunds". A model that knows what texts mean finds it, in another language too.

```
pnpm add @sdk-e/sawhorse-meaning
```

```ts
import { meaning } from "@sdk-e/sawhorse-meaning";

addOns: [search({ meaning: meaning() })],
```

`@sdk-e/sawhorse-meaning` is a small free model that runs inside your project. No key, and no text leaves your server. It takes about 330 MB of memory, and 160 MB are fetched once, when it is needed first.

- pnpm asks about a script of `onnxruntime-node`. Say no, in `pnpm-workspace.yaml`: `allowBuilds: { onnxruntime-node: false }`.
- In a container, put its folder on a volume, `meaning({ folder: "/data/models" })`, or it is fetched again after each release.
- It doesn't run on Alpine.

Any other embedding model of the AI SDK does it too, `search({ meaning: openai.embedding("text-embedding-3-small") })`. Its maker then gets every text that can be found.

What is new is found by its words at once, and by its meaning within a minute. With another model everything is read anew, in the background.

Words and meaning count together, so a name or a number is still found exactly.

## Very many records

PostgreSQL answers in well under a second with a hundred thousand texts. For millions, `search({ engine })` puts a search engine of your own in front: it gets what changes, and says what fits. When it fails, PostgreSQL answers. Whether somebody may read it is still decided here.
