# Found by search engines and readers

Every page already arrives with its words, its title and its languages: `sawhorse docs pages`. This add-on tells search engines which pages there are, and lets people follow what is new. It is made from your pages and models and stays true by itself.

```
pnpm add @sdk-e/sawhorse-seo
```

```ts
// sawhorse.config.ts
import { seo } from "@sdk-e/sawhorse-seo";
import { config } from "sawhorse";

export default config({
  addOns: [
    seo({
      pages: { "/recipes/:slug": "recipe" },
      feeds: { "/feed.xml": { of: "recipe", title: "New recipes", page: "/recipes/:slug" } },
      hide: ["/write"],
    }),
  ],
});
```

Three addresses are there now: `/sitemap.xml` with every page, `/robots.txt` with what robots should leave alone, and `/feed.xml` for people who read with a feed reader. Tell a search engine once where the first one is, in its tools for site owners. `/robots.txt` says it to all others. If you have a `public/robots.txt`, take it away.

Only what a guest may see stands in them: a recipe with `read: "when:published"` comes in once it is published, and goes again when it isn't. These addresses are open to everybody, also in a project that lets in no guests (`guests: false`): there, name no model whose `read` is `"everybody"`.

| | |
|---|---|
| `pages` | for each page with a placeholder, whose records fill it: `"/recipes/:slug": "recipe"` takes the field `slug`, `"/notes/:id": "note"` the id. Only some of them: `{ of: "recipe", where: { kind: "soup" } }`. Pages without a placeholder are there by themselves. One with a placeholder that isn't named here is left out |
| `feeds` | below |
| `hide` | where nobody should be led, with all below it. A hidden page is still open to who knows it: what is secret needs `read` and `roles`. `["/"]` hides all, for a copy on which you try things |
| `block` | robots that stay out, by the name they give: `["GPTBot"]`. They keep to it because they want to |

A page that shouldn't be in search engines though people lead there says so itself: `<meta name="robots" content="noindex" />` anywhere in it.

From 50,000 addresses on, the map is cut into files, and `/sitemap.xml` says where they are. With each record stands the day it last changed. Answers are kept for five minutes.

## Feeds

`/feed.xml` is RSS, `/feed.atom` Atom and `/feed.json` JSON Feed. Have as many as you like, one for each subject.

| | |
|---|---|
| `of` `where` `order` `limit` | whose records, which of them, the newest first when left out, 20 |
| `title` `text` | what the feed is called, and about what it is |
| `page` | the page of each record |
| `item(record)` | what is told of it: `{ title, text, html, picture, date }`. Left out: what people call it, and when it was made |

```ts
item: (recipe) => ({ title: recipe.title, text: recipe.summary, date: recipe.cookedOn }),
```

So that a reader finds the feed from any page, put this into `src/pages/layout.tsx`:

```tsx
<link rel="alternate" type="application/rss+xml" title="New recipes" href="/feed.xml" />
```
