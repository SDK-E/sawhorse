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

**Lists and objects**: `unique` `uniqueBy` `compact` `keyBy` `countBy` `sum` `sumBy` `sortBy` `maxBy` `minBy` `partition` `chunk` `range` `shuffle` `difference` `intersection` `pick` `omit` `mapValues` `isEqual` `move` `buildTree` `diff` `deepMerge`. To group, the language has `Object.groupBy`.
**Numbers**: `round` `clamp` `splitAmount` `parseNumber` `average` `median` `percentChange`
**Dates and times**: `now` `today` `localDate` `localTime` `zonedTime` `addMinutes` `addHours` `addDays` `addMonths` `addYears` `daysBetween` `minutesBetween` `age` `startOfWeek` `endOfWeek` `startOfMonth` `endOfMonth` `startOfQuarter` `startOfYear` `endOfYear` `weekday` `dateRange`
**Calendars**: `isWorkingDay` `addWorkingDays` `workingDaysBetween` `weekNumber` `monthGrid` `recurringDates` `formatRepeat` `formatRRule` `parseRRule` `isOpen` `openTimes` `freeSlots` `overlaps` `mergeRanges`
**Money and units**: `addTax` `removeTax` `convertMoney` `toCents` `fromCents` `convertUnit` `formatUnit`
**For people to read**: `formatDate` `formatTime` `formatDateTime` `formatDateRange` `timeAgo` `formatDuration` `formatNumber` `formatMoney` `formatPercent` `formatBytes` `formatList` `pluralize`
**Text**: `capitalize` `slugify` `truncate` `collapseWhitespace` `removeAccents` `initials` `escapeHtml`
**What people type**: `normalizeEmail` `isEmail` `normalizeUrl` `isUrl` `normalizePhone` `isPhone` `formatPhone` `normalizeIban` `isIban` `formatIban` `isBic` `isVatNumber`
**Keys**: `randomKey` `randomCode` `sha256` `sign` `verify` `safeEqual`
**Work and requests**: `sleep` `retry` `mapLimit` `memoize` `debounce` `withQuery` `fetchJson` `downloadText`
**On a page**, from `@sdk-e/sawhorse-helpers/react`: `useForm` `useCopy` `useNow` `useToday` `useDebounce` `useLocalStorage` `useIsMobile` `useOnline` `useShortcut` `useInfiniteScroll` `useSelection`
