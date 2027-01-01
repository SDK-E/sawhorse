# spreadsheets

Records as files of Excel and CSV, and files of people as records: each line is checked first, and what is wrong is shown. An add-on for `sawhorse`.

    pnpm add @sdk-e/sawhorse-spreadsheets

    // sawhorse.config.ts
    export default config({ addOns: [spreadsheets({ fill: ["create-member"] })] });

    // a page
    import { Download, FillFromSpreadsheet } from "@sdk-e/sawhorse-spreadsheets/react";
    <Download of={member} order="name" />
    <FillFromSpreadsheet action={createMember} />

- `of={members}` with `members = useList(member)` gives the list as it is sorted and filtered on the page.
- A file holds what the person who asks may see, 100,000 lines at most. The same for other programs: `/api/spreadsheets/member.xlsx` and `.csv`.
- Only the actions in `fill` can be filled, by who may do them. Each line becomes a call of its own. Their `limit` doesn't count there.
- Columns are found by the label or the name of a field. Commas, points and days are read as the column writes them, a link by the name people see.
- A text that begins with `=`, `+`, `-` or `@` stays a text.
- In your own code: `toExcel(rows, { of: member })`, `toCsv(rows)` and `readSpreadsheet(bytes)`.

All of it: `pnpm sawhorse docs spreadsheets`.
