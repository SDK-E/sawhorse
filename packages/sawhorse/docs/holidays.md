# Public holidays

The days on which a country doesn't work: for a deadline in working days, a shop that is closed, a calendar that shows them. More than 200 countries, and the parts of them that have days of their own.

```sh
pnpm add @sdk-e/sawhorse-holidays
```

```ts
import { addDays, addWorkingDays, today } from "sawhorse/helpers";
import { holidays } from "@sdk-e/sawhorse-holidays";

const free = holidays("DE-BY", { from: today(), to: addDays(today(), 60) });
const due = addWorkingDays(today(), 10, { holidays: free });
```

| | |
|---|---|
| `holidays("FR", 2027)` | those of a year: `[{ date: "2027-01-01", name: "Nouvel An" }, …]`, with the names people there know |
| `holidays("FR", 2027, { language: "en" })` | the same in English. What nobody translated is in English too |
| `holidays("GB-SCT", 2027)` | those of a part of the country. `"GB"` alone gives only what the whole country has |
| `{ halfDays: true }` | also the days on which people stop at noon. They say `from: "12:00"` |
| `holidayPlaces()`, `holidayPlaces("DE")` | all countries, and the parts of one, each with `code` and `name`: for a field in which people choose |

Closed on all of them, in [opening hours](helpers.md#calendars):

```ts
const shop = {
  week: { 1: ["09:00-18:00"] },
  except: Object.fromEntries(free.map(({ date }) => [date, []])),
  zone: "Europe/Berlin",
};
```

It works on the server. All countries together are too much for a page, so an [action](actions.md) gives it what it shows, and the page reads that with `useAsk`.

Days that follow the moon, such as the end of Ramadan, are counted ahead. A country may move them by a day when the time comes, so let somebody look where much depends on it.
