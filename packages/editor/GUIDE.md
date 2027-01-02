# editor

Formatted text that people write as they see it: headings, lists, to-do lists, links, quotes, tables. It is kept as Markdown. An add-on for `sawhorse`.

    pnpm add @sdk-e/sawhorse-editor

    // sawhorse.config.ts
    export default config({ addOns: [editor()] });

    // a model
    import { formatted } from "@sdk-e/sawhorse-editor";
    fields: { title: field.text(), body: formatted() }

    // a page
    import { Formatted } from "@sdk-e/sawhorse-editor/react";
    <Formatted text={news.body} />

- Every form asks for a `formatted()` field with the editor, the forms of admin too. Tables show its first words.
- It takes 20,000 letters, or as many as you say: `formatted({ max: 4000 })`.
- `formatted({ pictures: true })`: one chooses, pastes or drops a picture, and says what is on it. It is kept with the record, and whoever may read the record sees it. In text that several write, it is there for all once the text is saved.
- `<Formatted>` shows Markdown of anybody, also of an agent. HTML in it is shown as letters, and only pictures of your own project are shown.
- `plain(text, 160)` gives the words alone, for a mail, a preview or a search engine.
- `<Editor label value onChange error pictures />` is the editor for a form of your own. Keep its text in a field of the same kind, or its pictures are deleted after a month.
- `<Together of={news} record={one} field="body" />` is one text that several people, and agents, change at the same moment. It saves by itself.

All of it: `pnpm sawhorse docs editor`.
