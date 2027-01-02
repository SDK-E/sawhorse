# pdf

Invoices, tickets and reports as PDF, written like a page. No browser runs for it: an invoice of four pages takes a tenth of a second. An add-on for `sawhorse`.

    pnpm add @sdk-e/sawhorse-pdf

    // src/papers/invoice.tsx
    export const bill = paper({
      name: "invoice",
      of: (id) => invoice.get(id, { with: { lines: line } }),
      title: (one) => `Invoice ${one.number}`,
      draw: (one, { money, day }) => (
        <>
          <h1>Invoice {one.number}</h1>
          <p>{day(one.day)}</p>
          <table>…</table>
        </>
      ),
    });

    // sawhorse.config.ts
    export default config({ addOns: [pdf({ papers: [bill] })] });

    // a page
    <a href={`/api/pdf/invoice/${one.id}`}>PDF</a>

- Who may not read the record gets no paper.
- `await bill.make(id)` in an action gives `{ title, content }`, to keep with `storage.put` or to send by mail. `await toPdf(<p>…</p>, { title })` makes a PDF of anything.
- Plain HTML already looks right. `className="number"` puts a number to the right, `css` changes the look, `break-before: page` begins a new page.
- Pictures come from `public` (`/logo.svg`) or from a record (`/api/files/<id>`), never from elsewhere.
- Never import a paper into a page: link to its address.

All of it: `pnpm sawhorse docs pdf`.
