# search

One search over all a person may read. An add-on, on PostgreSQL alone.

```ts
// a model: all its texts, or a list of fields, its title first
export const note = model({ name: "note", fields: { title: field.text(), body: field.longText() }, search: true });

// sawhorse.config.ts
addOns: [search({ pages: { note: "/notes/:id" } })]

// on a page
<SearchBox in={["note"]} />   // from "@sdk-e/sawhorse-search/react"

// in code
const found = await find("red lantern", { in: [note], limit: 10 });

// for an agent
tools: { findInHandbook: finder({ name: "find-in-handbook", in: [handbook] }) }

// documents, as models: a folder, or what people upload
export const handbook = documents({ name: "handbook", folder: "docs/handbook" });
export const papers = documents({ name: "contract-paper", of: contract });
```

- Documents: Markdown, text and PDF, in pieces: `pages: { handbook: "/handbook/:file#:part" }`. An upload, and what it means, is found within a minute.
- Nobody finds what they may not read. A change counts at once.
- Accents, capitals, a typing mistake and a last word half typed don't matter.
- All words have to fit, or one with `any: true`, as in `finder`.
- Projects inside this one are searched too.

**By meaning.** `search({ meaning: meaning() })`, from `@sdk-e/sawhorse-meaning`, a small model in your project: "how do I get my money back" finds "Returns and refunds", in other languages too. Any embedding model of the AI SDK does it; its maker gets every text..

**Very many records.** `search({ engine })` puts your own search engine in front. Keep it as closed as your database.
