# Papers as PDF

Invoices, tickets, certificates, contracts and reports, written like a page and made from your records. No browser runs for it.

```
pnpm add @sdk-e/sawhorse-pdf
```

```tsx
// src/papers/invoice.tsx
import { paper } from "@sdk-e/sawhorse-pdf";
import { invoice, line } from "../models/invoice.ts";

export const bill = paper({
  name: "invoice",
  of: (id) => invoice.get(id, { with: { lines: line } }),
  title: (one) => `Invoice ${one.number}`,
  draw: (one, { money, day }) => (
    <>
      <header>
        <h1>Invoice {one.number}</h1>
        <img src="/logo.svg" alt="" width={120} />
      </header>
      <p>{day(one.sentOn)}</p>
      <table>
        <thead>
          <tr>
            <th>What</th>
            <th className="number">Price</th>
          </tr>
        </thead>
        <tbody>
          {one.lines.map(({ id, what, price }) => (
            <tr key={id}>
              <td>{what}</td>
              <td className="number">{money(price, "EUR")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  ),
});
```

```ts
// sawhorse.config.ts
import { pdf } from "@sdk-e/sawhorse-pdf";
import { config } from "sawhorse";
import { bill } from "./src/papers/invoice.tsx";

export default config({ addOns: [pdf({ papers: [bill] })] });
```

On a page it is a link. `?download` behind it saves the file instead of showing it.

```tsx
<a href={`/api/pdf/invoice/${one.id}`}>PDF</a>
```

`of` runs as whoever asks, so who may not read the record gets no paper. Link to the address and never import a paper into a page: what draws it belongs to the server.

## Keep it or send it

In an action, a job or a workflow, `make` gives the same file:

```ts
const { title, content } = await bill.make(id);
const file = await storage.put(`${title}.pdf`, content);
```

An invoice that was sent must not change when somebody edits the record. Keep the file then, with its `id` in a field of the record, and link to that.

`toPdf` makes a PDF of anything, without a record:

```tsx
const content = await toPdf(<h1>Hello</h1>, { title: "Hello" });
```

## How it looks

Plain HTML already looks right: headings, lists, tables, quotes. The names of the columns stand on every page again, and a row is never cut in two. `className="number"` puts a number to the right, `className="total"` makes a row bold, and `<header>` puts two things side by side.

All of these stand in a paper. The first four may also stand in `pdf({ … })`, for all papers at once:

| | |
| --- | --- |
| `css` | Your own look, on top of that. `break-before: page` begins a new page, `break-inside: avoid` keeps something together |
| `size`, `landscape` | `"a4"`, `"a3"`, `"a5"`, `"letter"`, `"legal"`, or in millimetres: `{ width: 86, height: 54 }` |
| `margin` | Around each page, in millimetres. 20 unless you say |
| `fonts` | Letters of your own, in `public`: `{ Brand: ["/fonts/brand.woff2", "/fonts/brand-bold.woff2"] }` |
| `language`, `zone` | How `money`, `number`, `day` and `time` are written, and where the clock stands: `"de"`, `"Europe/Berlin"`. A paper has one language, whoever opens it |
| `header`, `footer` | On every page. `<span className="pageNumber" />` and `<span className="totalPages" />` are filled in. Without a `footer` the title and the number stand there from the second page on, and `false` takes it away |
| `archive` | `true` makes a PDF/A-3, which can be read in thirty years |
| `attach` | Files inside the PDF, such as the lines of an invoice for another program: `[{ name: "lines.xml", content, type: "text/xml", says: "The lines" }]` |

Pictures come from the folder `public` (`/logo.svg`) or belong to a record (`/api/files/<id>`), and then only for who may see them. One from elsewhere is refused: put it into `public`.

The letters that come along are those of Latin, Greek and Cyrillic. For others, such as Arabic, Hebrew or Japanese, add a font: the first one of `fonts` that has a letter draws it. Without one there is a gap, and the log says which letters are missing.

## How long it takes

A page or two takes about 0.03 seconds, a table of 5,000 rows about 4. They are drawn in a thread of their own, one after the other, so the server goes on answering. For something really long, let a job make it and tell people when it is there.
