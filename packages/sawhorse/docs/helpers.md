# Helpers

Small functions for what everybody writes again and again: lists, dates and calendars, money, units, words, what people type, keys, requests. And hooks for pages.

```ts
import { addDays, formatMoney, sortBy, sumBy, today } from "sawhorse/helpers";

const due = addDays(today(), 30); // "2027-01-30"
const open = sortBy(invoices, "-amount", "name");
const total = formatMoney(sumBy(open, "amount"), "EUR"); // "€1,240"
```

The same function works in an action, in a tool and on a page. A page only loads the ones it uses.

Don't know its name? Say what you want to do, in your own words: `pnpm sawhorse docs remove duplicates` shows the code you would write by hand, the helper, and what it gives. This page ends with all of them, a line each. On the web they have [a page with a search](https://sawhorse.sdk.enterprises/helpers).

- **A date is text**: `"2026-12-31"`. So is a time: `"2026-12-31T09:30:00Z"`. That is how a model's fields give them, so nothing has to be turned into something else.
- **Days and hours.** A date plus days is a date. A time plus days is so many times 24 hours, and shows another hour once the clocks have changed. For the same hour on another day: `zonedTime(addDays("2026-03-28", 1), "12:00", "Europe/Paris")`.
- **They know who reads.** `formatDate`, `timeAgo`, `pluralize` and the others follow the language of the page, or of whoever asked for the action, and in a message that of each person who gets it. On a page the hours are those of its reader. In an action nobody knows them, so there it is the clock of the project: `timeZone: "Europe/Paris"` in `sawhorse.config.ts`, and without it UTC. For somebody else say whose: `formatDate(date, "long", { language: "fr", zone: "Europe/Paris" })`.
- **Money** is a number in whole units, as `field.money()` keeps it. `round(amount, 2)` rounds half away from zero, as on an invoice. `splitAmount(100, 3)` loses no cent.
- **A wrong value** is an error that says what to write instead.

## One or many, in every language

`pluralize(seats, "{0} seat", "{0} seats")` gives "1 seat" and "1,200 seats". Other languages have up to six forms. Your words say them, under the second of the two:

```json
// src/words/pl.json
{ "{0} seats": { "one": "{0} miejsce", "few": "{0} miejsca", "many": "{0} miejsc", "other": "{0} miejsca" } }
```

## What people type

`isEmail`, `isPhone`, `isIban`, `isBic`, `isUrl` and `isVatNumber` say whether it can be one, by its check digits where it has them. In a field, with the sentence a form shows:

```ts
account: field.text().refine(isIban, "This isn't the number of a bank account."),
phone: field
  .text()
  .overwrite((text) => normalizePhone(text, "FR") ?? text)
  .refine((text) => isPhone(text), "Write a phone number, like 06 12 34 56 78."),
```

`normalizePhone("06 12 34 56 78", "FR")` gives `"+33612345678"`, as one keeps it, and `undefined` when it is none. `formatPhone` and `formatIban` write it for people. `normalizeEmail`, `normalizeUrl` and `normalizeIban` go the same way. Whether a mail arrives, or a company has that VAT number, no check of letters can say.

## Calendars

What comes again is a small object.

```ts
const repeat = { every: "month", weekdays: [2], nth: 2 }; // the second Tuesday, Monday is 1
recurringDates("2027-01-12", repeat, { to: "2027-12-31" }); // all its dates, and `except` leaves some out
formatRepeat("2027-01-12", repeat); // "every month on the second Tuesday"
formatRRule(repeat); // "FREQ=MONTHLY;BYDAY=2TU", for a calendar file
```

A record keeps it as that text, in a `field.text()`, and `parseRRule` makes the object of it again.

They are dates. `zonedTime(date, "18:30", "Europe/Paris")` makes a time of each, the same hour in summer and winter. A month without a 31st is passed over, as in calendar apps, and `monthDay: -1` is always the last day.

Opening hours stand on the clock of their place, so they need its zone:

```ts
const shop = {
  week: { 1: ["09:00-12:30", "14:00-18:00"], 6: ["10:00-14:00"] },
  except: { "2026-12-24": ["09:00-12:00"], "2026-12-25": [] },
  zone: "Europe/Paris",
};
isOpen(shop, now());
freeSlots(shop, { from: now(), to: addDays(today(), 7), minutes: 45, busy: bookings, pause: 15 });
```

`freeSlots` gives `{ from, to }` for each time that is still free, and `busy` takes records with these two fields. Two people can still choose the same one: so the model that keeps the bookings says [never two at the same time](models.md#never-two-at-the-same-time).

For deadlines: `addWorkingDays(today(), 10, { holidays })`, `isWorkingDay`, `workingDaysBetween`. The [holidays of each country](holidays.md) are an add-on. For a page with a month on it: `monthGrid(date)`, `weekNumber(date)`.

## Tax, currencies and units

`addTax(100, 20)` and `removeTax(120, 20)` both give `{ net, tax, gross }`, which always add up to the cent. `convertMoney(100, "EUR", "USD", rates)` takes the rates you give it, and rounds as that currency does: yen have no cents. `toCents` and `fromCents` are for payment companies.

`convertUnit(5, "mile", "kilometer")` knows lengths, weights, volumes, areas, speeds, times and temperatures, and `formatUnit(8, "kilometer")` writes them as the reader's language does.

## In actions

| | |
|---|---|
| `await bed.first({ name })` | the first record that fits, or `undefined`. The newest, unless you say `{ order: "name" }`. A condition without a value is an error: any record would fit |
| `await bed.all({ sunny: true })` | all that fit, for what stays a few hundred. From 1,000 on it warns you and says where. Then go through them with `each()` |
| `ensureFound(await bed.first({ name }))` | what was found, or the answer `not_found` |
| `ensure(seats > 0, "All seats are taken.")` | goes on, or refuses as `conflict` with these words |
| `ensureAllowed(trip.owner === who)` | goes on, or refuses as `forbidden` |
| `ensureValid(to > from, "to", "It ends before it begins.")` | goes on, or the form says it at the field `to` |
| `requireUser()` | the id of who is signed in. Anybody else is asked to sign in |
| `await ensureLimit(phone, "3 per hour")` | counts one more for this name, or refuses as `limit_reached` |
| `await lock("seats of " + trip)` | for the same name one action after the other, until each has ended |

All but the first two come from `sawhorse`.

## For models and logs

| | |
|---|---|
| `estimateTokens(text)` | about how many tokens it is, for any model. Close enough to decide what fits, not to pay by |
| `truncateTokens(text, 2000)` | its beginning that fits, cut between words |
| `chunkText(text, { tokens: 400, overlap: 40 })` | pieces to search in, cut between paragraphs or sentences where that is possible |
| `toMarkdownTable(rows)` | records as a table, which a model reads better than JSON and with fewer tokens |
| `redact(text)` | takes out mail addresses, phone numbers, bank accounts, cards and keys, for a log or a model that needn't know them |
| `await measure("import", () => work())` | does it, and writes in the log how long it took |

An answer with a form of its own needs no helper: an agent with `output` gives it, see [agents](agents.md).

## Words, colors and files

| | |
|---|---|
| `bestMatch(typed, names)` | the one somebody most likely meant, for "did you mean". `similarity(one, other)` says how alike two are |
| `searchList(names, typed)` | those of a list on the page in which all typed words stand, without regard to capitals and accents |
| `highlight(text, typed)`, `linkify(text)` | a text in pieces, so that a page can mark what was searched for, or make links of addresses |
| `stripHtml(html)`, `wordCount(text)`, `readingTime(text)` | the words of a page, how many, and how many minutes they take |
| `mask(account)`, `uniqueName("Plan", names)` | only the end of it: `•••• 0189`. A name that isn't taken yet: `Plan 2` |
| `readableTextColor(color)`, `isReadable(text, behind)` | black or white on a color a customer chose, and whether people can read one on the other |
| `colorScale(color)`, `lighten`, `darken`, `mixColors` | all shades of one color, from 50 to 950, and colors beside it |
| `colorFor(name)` | always the same color for the same name, such as behind somebody's initials |
| `await zipFiles({ "a.txt": text })`, `unzipFiles(zip)` | several files in one, and out again. What would become too large is refused before it is opened |
| `await resizeImage(photo, { width: 1600 })` | makes a photo smaller in the browser before it is sent: some hundred KB in place of 6 MB |
| `safeFileName(title)` | a name that every computer takes for a file |

## On a page

From `sawhorse/react`:

| | |
|---|---|
| `useRecord(bed, id)`, `useRecord(bed, { name })` | one record, always as it is now. `undefined` until it is here, `null` when there is none |
| `useForm({ name: "", news: true })` | fields of a form you draw yourself: `<input {...form.bind("name")} />`, `form.values`, `form.isChanged`, `form.reset()`. `<ActionForm>` needs none of it |
| `useAutosave(draft, (draft) => ask("/api/actions/save-draft", draft))` | saves once somebody pauses, and what is left when they go. `state` is `saved`, `waiting`, `saving` or `failed`. Use `ask`, which throws what went wrong; `run` of `useAction` doesn't |
| `useLeaveWarning(form.isChanged, "Leave without saving?")` | asks before something unsaved is left, by a link or by closing the page |
| `useSteps(["who", "when", "pay"])` | a form in steps: `step`, `next`, `back`, `isLast`, and `number` of `count` to show |
| `useUndo(drawing)` | `{ value, set, undo, redo, canUndo, canRedo }` |
| `useCopy()` | `{ copied, copy }`: copies, and says so for two seconds |
| `useNow()`, `useToday()` | this minute, and today where the reader is. They go on by themselves |
| `useDebounce(text, 300)` | what was typed, once it stands still |
| `useLocalStorage("side", "left")` | a value this browser keeps, in all its tabs |
| `useSessionStorage("answer", "")` | a value this tab keeps, also through a reload |
| `useShortcut("mod+k", open)` | `mod` is ⌘ on a Mac and Ctrl elsewhere |
| `useInfiniteScroll(list.more)` | give it as `ref` to an element behind the last one |
| `useSelection(ids)` | which ones of a list are chosen |
| `const [ref, isVisible] = useVisible()` | whether an element is in sight |
| `const [ref, { width }] = useSize()` | how large it is, for what CSS can't do |
| `useInterval(next, isPlaying ? 5000 : undefined)` | again and again, until the page is left |
| `useIsMobile()`, `useMediaQuery("(hover: none)")`, `useOnline()` | a narrow screen, any other question of CSS, and whether there is a connection |
| `shareLink({ title, url })` | opens what the phone offers to send it on, or copies it |
| `downloadFile("plan.png", picture)` | gives somebody a file that the page made. From `sawhorse/helpers` |

## Find what you wrote by hand

```sh
pnpm sawhorse tidy           # what a helper would do in one call, and where
pnpm sawhorse tidy --write   # changes what means exactly the same
pnpm sawhorse tidy sortBy    # all places of one kind, with what to know about them
```

`--write` leaves alone what might mean something else, such as an order that ignores the reader's language. Name a helper to take those too: `pnpm sawhorse tidy sortBy --write`. Read the changes before you keep them. An agent takes `--json`. `compact`, `unique` and `now` are hardly shorter than what they replace: `tidy` names them only in files that import helpers already.

## All helpers

