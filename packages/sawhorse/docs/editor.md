# Text that people format

Headings, lists, to-do lists, links, quotes and tables, written as they will look. What is kept is Markdown: plain text that also an agent, a mail or another program can read.

```
pnpm add @sdk-e/sawhorse-editor
```

```ts
// sawhorse.config.ts
import { editor } from "@sdk-e/sawhorse-editor";
import { config } from "sawhorse";

export default config({ addOns: [editor()] });
```

```ts
// src/models/news.ts
import { formatted } from "@sdk-e/sawhorse-editor";
import { field, model } from "sawhorse";

export const news = model({
  name: "news",
  fields: { title: field.text(), body: formatted() },
  read: "everybody",
});
```

```tsx
// src/pages/news/[id].tsx
import { Formatted } from "@sdk-e/sawhorse-editor/react";

<Formatted text={one.body} />
```

Every form asks for such a field with the editor, the forms of admin too, and a table shows its first words. A field takes 20,000 letters; say another number with `formatted({ max: 4000 })`. In an action it stands the same way: `input: { message: formatted({ max: 4000 }).min(10) }`.

## Writing

There are buttons above the text, and the keys people know from elsewhere: Ctrl or ⌘ with B, I and K, `#` and a space for a heading, `-` for a list, `[ ]` for something to do. Text copied from a website keeps its headings, lists and links, and Markdown that is pasted becomes what it means. The editor is fetched when a form with such a field is opened, so other pages don't get heavier.

For a form of your own there is `<Editor label="Message" value={text} onChange={setText} error={wrong} />`.

## Several people in one text

```tsx
import { Together } from "@sdk-e/sawhorse-editor/react";

<Together of={news} record={one} field="body" />
```

Everybody who may change the record writes in it at the same moment, sees the others with their names, and takes back only what they wrote themselves. There is no button to save: each change is kept at once, and the record follows within ten seconds, in the name of whoever wrote. Until then a list shows the text from before.

- Whoever loses the connection goes on writing. It comes together when the connection is back.
- An agent, an action or a form that changes the field meanwhile overwrites nothing: what it changed comes into the open text. Only what was written into a paragraph that it took out goes with that paragraph.
- It works for any field that is `formatted()`, without a change of the model. Who may only read the record gets `<Formatted>`.

## What strangers write

`<Formatted>` is made for text of people you don't know, and of agents. HTML in it is shown as letters. Links go only to web pages, mail addresses and your own pages, and tell search engines not to count them. Only pictures of your own project are shown: one from elsewhere would tell its owner who reads the page. Its largest heading is the second size, because a page has its own title.

## Only the words

```ts
import { plain } from "@sdk-e/sawhorse-editor";

plain(one.body, 160); // for the description of a page, a preview or a mail
```

## Good to know

- A text that was written before as plain text in a `field.text()` stays as it is when you make the field `formatted()`.
- Pictures can't be put in from the editor yet. Give the model a field of its own for them: `field.image()`.
- In a form the last who saves wins. Where several people work on one text, use `<Together>`.
