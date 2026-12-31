# search

One search over all a person may read. An add-on, on PostgreSQL alone.

```ts
// a model: all its texts, or a list of fields, its title first
export const note = model({ name: "note", fields: { title: field.text(), body: field.longText() }, search: true });

// sawhorse.config.ts
export default config({ addOns: [search({ pages: { note: "/notes/:id" } })] });

// on a page
<SearchBox in={["note"]} />   // from "@sdk-e/sawhorse-search/react"

// in code
const found = await find("red lantern", { in: [note], limit: 10 }); // title, text, address …

// for an agent
tools: { findInHandbook: finder({ name: "find-in-handbook", in: [handbook] }) }

// documents, as models: a folder, or what people upload
export const handbook = documents({ name: "handbook", folder: "docs/handbook" });
export const papers = documents({ name: "contract-paper", of: contract });
```

- Documents: Markdown, text and PDF, in pieces: `pages: { handbook: "/handbook/:file#:part" }`. An upload is found within a minute, by who may read its record.
- Nobody finds what they may not read. A change counts at once.
- Accents, capitals and a typing mistake don't matter, the last word may be half typed.
- All words have to fit. `any: true`: one is enough, as in `finder`.
- `text` is where it fits, 200 letters or `length`.
- "car" doesn't find "automobile".
- Projects inside this one are searched too: `pages: { product: "/shop/products/:id" }`.

## Very many records

With 100,000, a word that stands in all takes a second. `search({ engine })` puts one of your own in front: `put`, `drop`, `find`. Keep it as closed as the database..
