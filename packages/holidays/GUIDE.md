# holidays

The public holidays of more than 200 countries and their parts, for deadlines, calendars and opening hours. An add-on for `sawhorse`, and it works without it.

    pnpm add @sdk-e/sawhorse-holidays

    import { addDays, addWorkingDays, today } from "sawhorse/helpers";
    import { holidays } from "@sdk-e/sawhorse-holidays";

    const free = holidays("DE-BY", { from: today(), to: addDays(today(), 60) });
    const due = addWorkingDays(today(), 10, { holidays: free });

- `holidays("FR", 2027)` gives those of a year: `[{ date: "2027-01-01", name: "Nouvel An" }, …]`. The names are those of the country, or `{ language: "en" }`.
- A part of a country is written as `"DE-BY"`, `"GB-SCT"`, `"US-LA"`. Without it you get only what the whole country has.
- `holidayPlaces()` gives all countries, and `holidayPlaces("DE")` its parts, each with `code` and `name`: for a field in which people choose.
- Days on which people stop at noon come with `{ halfDays: true }`, and say `from: "12:00"`.
- Closed on all of them: `except: Object.fromEntries(free.map(({ date }) => [date, []]))` in the opening hours.
- It is for the server: all countries together are too much for a page. An action or an address of yours gives a page what it shows.
- Dates that follow the moon are counted ahead, and a country may move them by a day when the time comes.

The dates are those of the package [date-holidays](https://github.com/commenthol/date-holidays), its data under CC BY-SA 4.0.
