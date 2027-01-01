# Files of Excel and CSV

People take their records out as a file, and bring theirs in. A file they give is read line by line first, and they see what is right and what is wrong before anything is kept.

```
pnpm add @sdk-e/sawhorse-spreadsheets
```

```ts
// sawhorse.config.ts
import { spreadsheets } from "@sdk-e/sawhorse-spreadsheets";
import { config } from "sawhorse";

export default config({
  addOns: [spreadsheets({ fill: ["create-member"] })],
});
```

```tsx
// src/pages/members.tsx
import { Page, Row, Table, useList } from "sawhorse/react";
import { Download, FillFromSpreadsheet } from "@sdk-e/sawhorse-spreadsheets/react";
import { createMember } from "../actions/members.ts"; // export const { create: createMember } = member.tools
import { member } from "../models/member.ts";

export default function Members() {
  const members = useList(member, { order: "name" });
  return (
    <Page title="Members">
      <Row>
        <Download of={members} />
        <FillFromSpreadsheet action={createMember} />
      </Row>
      <Table of={members} filters={["name", "kind"]} />
    </Page>
  );
}
```

## Out

`<Download of={members} />` gives a file of Excel with the whole list, sorted and filtered as it stands on the page. `as="csv"` gives one for other programs. Without a list, `of={member}` takes all of a model. `where`, `order` and `columns={["name", "born"]}` say what is in it, and `label` what stands on the button. A file holds what the person who asks may see, never more, and 100,000 lines at most.

Numbers are numbers in it, money has its currency above it, a link is the name people see, and hours are those of the person's clock. A text that begins with `=`, `+`, `-` or `@` stays a text: nobody can put a formula into your bookkeeper's file by writing it into a form.

Other programs get the same at `/api/spreadsheets/member.xlsx` and `/api/spreadsheets/member.csv`, with a key that may `list-member`. What they want goes in `options`, written as JSON: `?options={"where":{"kind":"full"},"order":"name"}&zone=Europe/Paris`.

## In

`<FillFromSpreadsheet action={createMember} />` takes a file of Excel (`.xlsx`) or CSV and does the action once for each line. Only actions that stand in `fill` can be filled, by their name, and only by whoever may do them. An action's `limit` doesn't count there, so name none that costs money or writes to strangers.

- The first line says what stands in each column: the label or the name of a field, in any case, with or without accents. What isn't found can be chosen from a list.
- Each line is checked by the rules of the action. The same mistake in fifty lines is shown once, with its lines.
- `1.234,50` and `1,234.50`, `31/12/2026` and `12/31/2026`: a column is read as its own lines write it. Where they don't say it, the language of the person decides.
- A link is found by the name people see. Are there two of that name, the line is wrong instead of guessed.
- `yes`, `oui`, `ja`, `x` and `1` are a yes. A list has `;` or `,` between its values. Files and pictures can't come this way.

Each line becomes a call of its own, so it has its history and can be taken back, and a program that stops in the middle goes on where it was. Somebody may give the same file twice. Where that matters, say what there is only one of (`unique: ["email"]`), and fill an action that puts instead of adds:

```ts
export const bringMember = action({
  name: "bring-member",
  inputSchema: member.pick("name", "email", "born"),
  roles: ["treasurer"],
  execute: member.put, // changes the one with this email, or adds it
});
```

## In your own code

| | |
|---|---|
| `toExcel(rows, { of, columns, zone })` | the bytes of a file, to send with a mail or to keep. `of: member` gives labels and kinds. `columns` takes names and columns of your own: `{ label: "Total", value: (row) => row.price * row.count }`. Without `of`, any rows do, such as those of `sql` |
| `toCsv(rows, { … })` | the same as a text |
| `readSpreadsheet(bytes)` | the lines of the first sheet: texts, numbers, days as `Date`, and `null` |

| `spreadsheets({ … })` | |
|---|---|
| `fill` | the names of the actions that may be filled |
| `maxSize` | the biggest file in bytes: 10 MB |
| `maxLines` | the most lines in it: 10,000 |
