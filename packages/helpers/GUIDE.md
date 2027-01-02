# helpers

What everybody writes again and again, written once. Each does one thing, works on the server and in the browser, and costs a page nothing when it isn't used.

```ts
import { addDays, formatMoney, pluralize, sortBy, sumBy, today } from "@sdk-e/sawhorse-helpers";

const due = addDays(today(), 30); // "2027-01-30"
const open = sortBy(invoices, "-amount", "name");
const line = `${pluralize(open.length, "{0} invoice", "{0} invoices")}, ${formatMoney(sumBy(open, "amount"), "EUR")}`;
```

- A date is `"2026-12-31"`, a time is `"2026-12-31T09:30:00Z"`. Both are text. A date plus days is a date.
- What people read follows their language and zone by itself. For a mail to somebody else, say whose: `formatDate(date, "long", { language: "fr", zone: "Europe/Paris" })`.
- A wrong value is an error that says what to write instead.

All of them, each with an example: [HELPERS.md](HELPERS.md), or in a project `pnpm sawhorse docs helpers`. The names are those one guesses:

- **Lists and objects**: `unique` `keyBy` `sortBy` `sumBy` `partition` `pick` `isEqual` `buildTree`. To group, the language has `Object.groupBy`.
- **Numbers, money, units**: `round` `splitAmount` `parseNumber` `median` `addTax` `convertMoney` `toCents` `convertUnit`
- **Dates and times**: `today` `addMonths` `daysBetween` `startOfWeek` `dateRange` `zonedTime`
- **Calendars**: `recurringDates` `addWorkingDays` `isOpen` `freeSlots` `overlaps` `monthGrid`
- **For people to read**: `formatDate` `timeAgo` `formatMoney` `formatNumber` `formatList` `formatRepeat` `pluralize`
- **Text**: `slugify` `truncate` `initials` `stripHtml` `highlight` `linkify` `searchList` `bestMatch` `mask`
- **Colors and files**: `readableTextColor` `colorFor` `mixColors` `resizeImage` `zipFiles` `safeFileName`
- **What people type**: `isEmail` `normalizePhone` `isIban` `isVatNumber` `normalizeUrl`
- **For models and logs**: `estimateTokens` `chunkText` `toMarkdownTable` `redact` `measure`
- **Keys**: `randomKey` `sha256` `sign` `verify` `safeEqual`
- **Work and requests**: `retry` `mapLimit` `memoize` `debounce` `withQuery` `fetchJson`
- **On a page**, from `@sdk-e/sawhorse-helpers/react`: `useForm` `useAutosave` `useLeaveWarning` `useSteps` `useUndo` `useCopy` `useNow` `useDebounce` `useLocalStorage` `useShortcut` `useInfiniteScroll` `useSelection` `useVisible` `useSize` `shareLink`
