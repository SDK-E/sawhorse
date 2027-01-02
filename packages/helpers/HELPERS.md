# All helpers

## lists

unique(["a", "b", "a"]) // ["a", "b"]
    Each value once.
uniqueBy([{ id: 1 }, { id: 2 }, { id: 1 }], "id") // [{ id: 1 }, { id: 2 }]
    The first of those that are the same by a field.
compact(["Ada", undefined, "", "Bob"]) // ["Ada", "Bob"]
    Without what is empty: undefined, null, false, 0 and "".
keyBy([{ id: "a", name: "Ada" }], "id") // { a: { id: "a", name: "Ada" } }
    Finds them by a field from now on. For a list under each key take `Object.groupBy`.
countBy([{ kind: "tea" }, { kind: "tea" }, { kind: "milk" }], "kind") // { tea: 2, milk: 1 }
    How many there are of each.
sum([0.1, 0.2]) // 0.3
    All of them together, so that 0.1 and 0.2 are 0.3.
sumBy([{ price: 2.5 }, { price: 4 }], "price") // 6.5
    Adds up a field. What is missing counts as nothing. It rounds nothing, it only keeps 15 digits, so that no dust stays: for cents with parts of a cent take `round(sumBy(lines, "price"), 2)`.
sortBy([{ name: "Zoe" }, { name: "Élan" }], "name") // [{ name: "Élan" }, { name: "Zoe" }]
sortBy([{ at: 1 }, { at: 3 }], "-at") // [{ at: 3 }, { at: 1 }]
    In order of one field or several, `-` for the last first, as in `list({ order: "-at" })`. What is missing stands at the end.
maxBy([{ at: "2026-01-02" }, { at: "2026-03-01" }], "at") // { at: "2026-03-01" }
    The one with the most of something, and `minBy` the one with the least. Works for dates and words too.
minBy([{ price: 4 }, { price: 2 }], "price") // { price: 2 }
    The one with the least of something.
partition([1, 2, 3], (one) => one > 1) // [[2, 3], [1]]
    Those that fit, and the others.
chunk([1, 2, 3], 2) // [[1, 2], [3]]
    In pieces of this many.
range(3) // [0, 1, 2]
range(1, 4) // [1, 2, 3]
    The numbers from one to another, the last one not included.
shuffle([7, 7]) // [7, 7]
    In another order each time.
difference([1, 2, 3], [2]) // [1, 3]
    What is in the first list and not in the second.
intersection([1, 2, 3], [2, 3, 4]) // [2, 3]
    What is in both.
pick({ id: 1, name: "Ada", born: 1815 }, ["id", "name"]) // { id: 1, name: "Ada" }
    Some fields of an object.
omit({ id: 1, secret: "x" }, ["secret"]) // { id: 1 }
    All fields but these.
mapValues({ tea: 2, milk: 1 }, (many) => many * 10) // { tea: 20, milk: 10 }
    The same names with other values.
isEqual({ a: [1] }, { a: [1] }) // true
    Whether two values hold the same, however deep.
move(["a", "b", "c"], 0, 2) // ["b", "c", "a"]
    One of them at another place, as after dragging it.
buildTree([{ id: 1 }, { id: 2, parent: 1 }], { parent: "parent" }) // [{ id: 1, children: [{ id: 2, parent: 1, children: [] }] }]
    A tree from a flat list in which each says whom it lies under. One whose parent isn't in the list stands at the top.
diff({ name: "Ada", town: "London" }, { name: "Ada", town: "Paris" }) // { town: { from: "London", to: "Paris" } }
    The fields in which two versions differ, each as it was and as it is.
deepMerge({ look: { dark: false, size: 1 } }, { look: { dark: true } }) // { look: { dark: true, size: 1 } }
    Puts one object over another, also what lies inside them. Both stay as they are, and a list takes the place of a list.

## numbers

round(1.005, 2) // 1.01
round(-2.5) // -3
    Rounds to this many places after the point, half away from zero, as on an invoice.
clamp(120, 0, 100) // 100
    Not less than one and not more than the other.
splitAmount(100, 3) // [33.34, 33.33, 33.33]
splitAmount(100, [2, 1]) // [66.67, 33.33]
    Splits an amount so that nothing is lost: evenly, or by weights.
parseNumber("1,234.5 €") // 1234.5
parseNumber("1.234,5", "de") // 1234.5
    Reads a number as somebody typed it, with the signs of their language. Nothing when it is none.
average([2, 3, 7]) // 4
    The average. Nothing when there are no numbers.
median([1, 2, 900]) // 2
median([1, 2, 3, 4]) // 2.5
    The one in the middle: half are less, half are more. One that is far off hardly moves it.
percentChange(80, 100) // 0.25
    How much more it became, as a share of what it was, for `formatPercent`. Nothing when it was nothing before.

## money

addTax(99.99, 20) // { net: 99.99, tax: 20, gross: 119.99 }
    Tax on top of a price, `rate` in percent. The three always add up to the cent.
removeTax(120, 20) // { net: 100, tax: 20, gross: 120 }
    The tax that is in a price already.
convertMoney(100, "EUR", "USD", { EUR: 1, USD: 1.085 }) // 108.5
convertMoney(100, "USD", "JPY", { USD: 1.085, JPY: 169.4 }) // 15613
    An amount in another currency, rounded as that one is. `rates`: how much of each one gets for the same one, as banks publish them for a euro. The same one counts as 1.
toCents(19.99) // 1999
toCents(500, "JPY") // 500
    An amount in the smallest piece of its currency, as payment companies count. Yen have none smaller.
fromCents(1999) // 19.99
    The other way round.

## units

convertUnit(26.2, "mile", "kilometer") // 42.1648128
convertUnit(68, "fahrenheit", "celsius") // 20
    From one unit to another: lengths, weights, volumes, areas, speeds, times and temperatures. Gallons and fluid ounces are those of the United States.
formatUnit(42.195, "kilometer") // "42.2 km"
formatUnit(3, "hour", { unitDisplay: "long" }, { language: "fr" }) // "3 heures"
    A number with its unit, as people read it.

## dates

now() > "2026-01-01T00:00:00Z" // true
    This moment, as a field of time holds it.
today("Europe/Paris").length // 10
    The date it is where the reader is, or in a zone.
localDate("2026-12-31T23:30:00Z", "Europe/Paris") // "2027-01-01"
    The date on which a time falls, where the reader is or in a zone. A date stays what it is.
localTime("2026-07-01T07:30:00Z", "Europe/Paris") // "09:30"
    What the clock shows at a time.
zonedTime("2026-07-01", "09:30", "Europe/Paris") // "2026-07-01T07:30:00.000Z"
    The time at which the clock shows this on a date. Right also on days when the clocks change.
addMinutes("2026-12-31T23:50:00Z", 15) // "2027-01-01T00:05:00.000Z"
    Some minutes later, or earlier with a minus.
addHours("2026-12-31T23:00:00Z", -2) // "2026-12-31T21:00:00.000Z"
    Some hours later, or earlier.
addDays("2026-12-31", 1) // "2027-01-01"
    Some days later, or earlier. A date gives a date. A time gives a time, and each day is 24 hours: after the clocks change, it shows another hour. For the same hour take `zonedTime(addDays(localDate(time), 1), localTime(time))`.
addMonths("2027-01-31", 1) // "2027-02-28"
    Some months later, or earlier. The 31st becomes the last day of a shorter month.
addYears("2028-02-29", 1) // "2029-02-28"
    Some years later, or earlier.
daysBetween("2026-12-30", "2027-01-02") // 3
    How many days from one date to another. A time counts as its date where the reader is.
minutesBetween("2026-12-31T09:00:00Z", "2026-12-31T10:30:00Z") // 90
    How many minutes from one time to another.
age("1990-06-15", "2026-06-14") // 35
    How many years old somebody is, or was on a date.
startOfWeek("2026-12-31") // "2026-12-28"
    The Monday of its week.
endOfWeek("2026-12-31") // "2027-01-03"
    The Sunday of its week.
startOfMonth("2026-12-31") // "2026-12-01"
    The first date of its month.
endOfMonth("2028-02-10") // "2028-02-29"
    The last date of its month.
startOfQuarter("2026-12-31") // "2026-10-01"
    The first date of its quarter.
startOfYear("2026-12-31") // "2026-01-01"
    The first date of its year.
endOfYear("2026-02-10") // "2026-12-31"
    The last date of its year.
weekday("2026-12-31") // 4
    The day of the week, from 1 for Monday to 7 for Sunday.
dateRange("2026-12-30", "2027-01-01") // ["2026-12-30", "2026-12-31", "2027-01-01"]
    All dates from one to another, both included.

## calendar

isWorkingDay("2026-12-25", { holidays: ["2026-12-25"] }) // false
    Whether people work on a date.
addWorkingDays("2026-12-24", 2, { holidays: ["2026-12-25"] }) // "2026-12-29"
addWorkingDays("2026-12-26", 0) // "2026-12-28"
    So many working days later, or earlier. With 0 the date itself, or the next one on which people work.
workingDaysBetween("2026-12-24", "2026-12-29", { holidays: ["2026-12-25"] }) // 2
    How many working days there are after one date, up to and with another.
weekNumber("2027-01-01") // 53
    The number of its week, as calendars in Europe count: week 1 has the first Thursday of the year.
monthGrid("2027-02-10").map((week) => week[0]) // ["2027-02-01", "2027-02-08", "2027-02-15", "2027-02-22"]
monthGrid("2027-02-10", 7)[0]?.[0] // "2027-01-31"
    The weeks of a month for a calendar, each with seven dates. The first and the last reach into the months beside it. `begins`: the day on which a week begins, 7 for Sunday.

## repeats

recurringDates("2027-01-04", { every: "week", weekdays: [1, 3], count: 3 }) // ["2027-01-04", "2027-01-06", "2027-01-11"]
recurringDates("2027-01-31", { every: "month", monthDay: -1 }, { to: "2027-03-31" }) // ["2027-01-31", "2027-02-28", "2027-03-31"]
    The dates on which something comes again, as calendars count them: a month without a 31st is passed over, and the first date counts only when it fits. With a clock: `zonedTime(date, "09:30", zone)` for each.

## repeat-text

formatRRule({ every: "month", weekdays: [2], nth: 2, count: 6 }) // "FREQ=MONTHLY;BYDAY=2TU;COUNT=6"
    The repeat as calendar apps write it in their files (RRULE). `zone`: where it happens, when it has a time of day.
parseRRule("FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,FR") // { every: "week", interval: 2, weekdays: [1, 5] }
    Reads an RRULE from the file of a calendar app. What it can't keep exactly is an error, so nothing is read wrong.
formatRepeat("2027-01-04", { every: "week", interval: 2, weekdays: [1, 5] }) // "every 2 weeks on Monday and Friday"
formatRepeat("2027-01-12", { every: "month", weekdays: [2], nth: 2, until: "2027-06-30" }) // "every month on the second Tuesday, until June 30, 2027"
    The repeat in words. In another language with the project's words for these sentences, as `pluralize`.

## opening

overlaps({ from: "2026-07-01", to: "2026-07-05" }, { from: "2026-07-05", to: "2026-07-08" }) // true
    Whether two have a moment in common. One that begins when the other ends doesn't.
mergeRanges([{ from: "2026-07-04", to: "2026-07-08" }, { from: "2026-07-01", to: "2026-07-03" }]) // [{ from: "2026-07-01", to: "2026-07-08" }]
    In order, and those that overlap or touch as one.
wholeDays("2026-07-01", "Europe/Paris") // { from: "2026-06-30T22:00:00.000Z", to: "2026-07-01T22:00:00.000Z" }
    A day, or from one to another, as the moments at which it begins and is over there. So one asks for all that happens on it. A time stays what it is.
isOpen({ week: { 4: ["09:00-18:00"] }, zone: "Europe/Paris" }, "2026-12-31T09:30:00Z") // true
    Whether it is open at a time.
openTimes({ week: { 4: ["09:00-18:00"] }, zone: "Europe/Paris" }, { from: "2026-12-28", to: "2027-01-03" }) // [{ from: "2026-12-31T08:00:00.000Z", to: "2026-12-31T17:00:00.000Z" }]
    When it is open, from one time or date to another. Right also on days when the clocks change.
freeSlots({ week: { 4: ["09:00-11:00"] }, zone: "UTC" }, { from: "2026-12-31", to: "2026-12-31", minutes: 60, busy: [{ from: "2026-12-31T09:00:00Z", to: "2026-12-31T10:00:00Z" }] }) // [{ from: "2026-12-31T10:00:00.000Z", to: "2026-12-31T11:00:00.000Z" }]
    The times at which something that takes so long can still begin: it is open, and nothing else is there.

## format

formatDate("2026-12-31") // "Dec 31, 2026"
formatDate("2026-12-31", { weekday: "long" }) // "Thursday"
formatDate("2026-12-31", "long", { language: "fr" }) // "31 décembre 2026"
    A date as people read it. Of a time, its date where the reader is.
formatTime("2026-12-31T09:30:00Z", { language: "de", zone: "Europe/Berlin" }) // "10:30"
    What the clock shows, as people read it.
formatDateTime("2026-12-31T09:30:00Z", "medium", { language: "de", zone: "Europe/Berlin" }) // "31.12.2026, 10:30"
    The date and the clock.
formatDateRange("2026-12-28", "2026-12-31", "long") // "December 28 – 31, 2026"
    From one date or time to another, without saying anything twice.
timeAgo("2026-12-31T09:00:00Z", { from: "2026-12-31T12:00:00Z" }) // "3 hours ago"
timeAgo("2027-01-01", { from: "2026-12-31" }) // "tomorrow"
    How long ago it was, or how soon it will be. Of a date in days: "yesterday", "in 3 days".
formatDuration(90) // "1 hr, 30 min"
    So many minutes as hours and minutes.
formatNumber(1234.5) // "1,234.5"
formatNumber(1234.5, {}, { language: "de" }) // "1.234,5"
    A number with the signs of the reader's language.
formatMoney(1200, "EUR") // "€1,200"
formatMoney(1200, "EUR", { trailingZeroDisplay: "auto" }) // "€1,200.00"
formatMoney(12.5, "EUR", {}, { language: "de" }) // "12,50 €"
    An amount of money. A whole one stands without its cents, unless you ask for them.
formatPercent(0.256) // "25.6%"
    A share of one as percent.
formatBytes(1_500_000) // "1.5 MB"
    The size of a file.
formatList(["Lyon", "Vienna", "Annecy"]) // "Lyon, Vienna, and Annecy"
formatList(["tea", "milk"], "or") // "tea or milk"
    Several as one would say them. With `"or"` as a choice.
pluralize(1, "{0} seat", "{0} seats") // "1 seat"
pluralize(1200, "{0} seat", "{0} seats") // "1,200 seats"
    The right form for so many, in every language. The project's words say the others under the second form: `{ "{0} seats": { "one": "{0} place", "other": "{0} places" } }`, with as many forms as the language has.

## words

capitalize("élan") // "Élan"
capitalize("istanbul", "tr") // "İstanbul"
    The first letter in capitals, as its language writes it.
slugify("Crème brûlée & tea") // "creme-brulee-and-tea"
slugify("Größe", "de") // "groesse"
    A text for an address of a page. Letters of other scripts are written in ours.
truncate("A long walk by the sea", 12) // "A long walk…"
    So many letters at most, cut between two words.
collapseWhitespace("  a\n  b ") // "a b"
    One blank between words, and none around them.
removeAccents("Crème brûlée") // "Creme brulee"
    Letters without their accents, to compare what people typed.
initials("Ada King Lovelace") // "AL"
    The first letters of a name, two at most.
escapeHtml("<b>Tom & Co</b>") // "&lt;b&gt;Tom &amp; Co&lt;/b&gt;"
    A text that is safe inside HTML you write yourself.

## texts

camelCase("Date of birth") // "dateOfBirth"
    As names are written in code.
pascalCase("date of birth") // "DateOfBirth"
    As types and components are named.
kebabCase("dateOfBirth") // "date-of-birth"
    As files and CSS are named. For an address of a page there is `slugify`.
snakeCase("dateOfBirth") // "date_of_birth"
    As columns of a database are named.
wordCount("It's a long walk.") // 4
    How many words, also in a language that writes none apart, such as Japanese.
readingTime("A short note.") // 1
    How many minutes it takes to read, at 230 words each. At least one.
stripHtml("<h1>Tea</h1><p>Hot &amp; <b>sweet</b></p>") // "Tea Hot & sweet"
    The words of a piece of HTML, for a preview or a search. What comes out is plain text, so it isn't safe as HTML again: there is `escapeHtml` for that.
similarity("Müller", "muller") // 1
similarity("kitten", "mitten") // 0.83
    How alike two texts are, from 0 to 1. Capitals and accents don't count.
bestMatch("Strasburg", ["Salzburg", "Strasbourg"]) // "Strasbourg"
bestMatch("Tokyo", ["Salzburg", "Strasbourg"]) // undefined
    The one of a list that somebody most likely meant, or nothing when none is near: for "did you mean".
searchList(["Café René", "Tea room"], "rene caf") // ["Café René"]
    Those of a list on the page in which all typed words stand, in any order, without regard to capitals and accents. For thousands let the server search.
highlight("Café René", "rene") // [{ text: "Café ", isMatch: false }, { text: "René", isMatch: true }]
    A text in pieces, so that a page can mark what was searched for: `<mark>` around those that match.
linkify("See example.com? No: https://example.com/a.") // [{ text: "See example.com? No: " }, { text: "https://example.com/a", href: "https://example.com/a" }, { text: "." }]
    A text in pieces, so that a page can make links of the addresses somebody wrote in it. Only for the web and for mail, so nothing else can be pressed.
mask("FR76 3000 6000 0112 3456 7890 189") // "•••• 0189"
    Only the end of something one should recognise and not read, such as an account.
uniqueName("Plan", ["Plan", "Plan 2"]) // "Plan 3"
    A name that isn't taken yet.

## colors

contrastRatio("black", "white") // 21
    How well one color stands out from another, from 1 to 21, as the rules for readable pages count it.
isReadable("#777", "white") // false
isReadable("#777", "white", "large") // true
    Whether people can read a text in this color on that one. Large letters need less.
readableTextColor("#ffd400") // "#000000"
readableTextColor("navy") // "#ffffff"
    The one of two colors that is read better on this one, such as on the color a customer chose.
mixColors("#ff0000", "#0000ff", 0.5) // "#8c53a2"
    A color between two, as the eye sees it. 0 is the first one, 1 the second.
lighten("#2357d8", 0.1) // "#3f77fb"
    The same color, lighter: 0.1 is a step one sees.
darken("#2357d8", 0.1) // "#0735b6"
    The same color, darker.
colorScale("#2357d8")[700] // "#1c4bbf"
    All shades of one color, from 50, nearly white, to 950, nearly black: for a look made from one color.
colorFor("Ada") === colorFor("Ada") // true
    A color that always belongs to the same name, such as behind somebody's initials. White letters can be read on each.

## files

safeFileName("Offer 1/2: tea?.pdf") // "Offer 1-2 tea.pdf"
    A name that every computer takes for a file.
fileExtension("Photo.final.JPG") // "jpg"
    What stands after the last dot, in small letters. What a file really is, its first bytes say: `storage` looks at those.
Object.keys(unzipFiles(await zipFiles({ "a/one.txt": "1", "two.txt": "2" }))) // ["a/one.txt", "two.txt"]
    Several files in one. A slash in a name makes a folder.
Object.keys(unzipFiles(await zipFiles({ "two.txt": "2" }))) // ["two.txt"]
    The files in a ZIP, by their names. One that would become larger than `most` is refused before it is opened, and so is a name that leads out of its folder.
await resizeImage(photo, { width: 1600 })
    Makes a picture smaller in the browser, before it is sent: a photo of a phone goes from 6 MB to some hundred KB, and loses where it was taken. On the server `storage` gives each width by itself.
await averageColor(photo)
    The color a picture has on the whole, in the browser: to stand in its place until it is there, or behind it.

## contact

normalizeEmail(" Ana@Example.com ") // "ana@example.com"
    A mail address as one keeps it: in small letters, nothing around it. Nothing when it is none.
isEmail("ana@example") // false
    Whether it is written like a mail address. Only a mail to it says whether somebody reads there.
normalizeUrl("Example.com/prices") // "https://example.com/prices"
normalizeUrl("ana@example.com") // undefined
    A web address as somebody typed it, complete. Nothing when it leads to no site.
isUrl("https://example.com") // true
isUrl("example.com") // false
    Whether it is a complete web address, with `https://` or `http://`.
normalizePhone("06 12 34 56 78", "FR") // "+33612345678"
    A phone number as one keeps it and calls it from everywhere. `country`: where a number without + is from. Nothing when it is none.
isPhone("+33 6 12 34 56 78") // true
isPhone("06 12 34", "FR") // false
    Whether there can be such a phone number.
formatPhone("+33612345678") // "+33 6 12 34 56 78"
formatPhone("+33612345678", "FR") // "06 12 34 56 78"
    A phone number for people to read. `country`: where they are, so its own numbers stand as one dials them there.
normalizeIban("fr76 3000 6000 0112 3456 7890 189") // "FR7630006000011234567890189"
normalizeIban("FR76 3000 6000 0112 3456 7890 188") // undefined
    The number of a bank account as one keeps it. Nothing when it is none: its own check digits say so.
isIban("DE89 3704 0044 0532 0130 00") // true
    Whether it is the number of a bank account.
formatIban("DE89370400440532013000") // "DE89 3704 0044 0532 0130 00"
    The number of a bank account for people to read, in groups of four.
isBic("DEUTDEFF") // true
    Whether it is the code of a bank.
isVatNumber("FR 40 303 265 045") // true
isVatNumber("FR 40 303 265 046") // false
    Whether it is a VAT number of a country in Europe: its form and its check digits. Whether a company has it, only the tax office says.

## prompts

estimateTokens("How many seats are left?") // 6
    About how many tokens a text is for a model. A guess without its maker's own list, near enough to choose what fits: a few in a hundred off for English, French or code, more for a short text or another script.
truncateTokens("one two three four five", 2) // "one two"
    The beginning of a text, so that it has about this many tokens at most.
chunkText("One is here. Two is there.", { tokens: 5 }) // ["One is here.", "Two is there."]
    A long text in pieces for a model or a search by meaning. It is cut between paragraphs, else between sentences.
toMarkdownTable([{ name: "Ada", born: 1815 }]) // "| name | born |\n| --- | --- |\n| Ada | 1815 |"
toMarkdownTable([{ id: "x", name: "Ada" }], ["name"]) // "| name |\n| --- |\n| Ada |"
    Records as a table in Markdown. For a model it is shorter than JSON, because the fields stand there once.
redact("Mail ana@example.com or call +33 6 12 34 56 78") // "Mail [email] or call [phone]"
redact("ana@example.com sent sk-abcdefghijklmnop1234", ["key"]) // "ana@example.com sent [key]"
    A text without what a log, a model or another company shouldn't get: keys and passwords, cards, bank accounts, mail addresses and phone numbers with their country. It finds what has a known form, not names or streets.

## keys

randomKey().length // 32
    A key nobody guesses, for an address: 24 random bytes as 32 letters.
randomCode(6).length // 6
    A code of digits that somebody types. Let it end soon, and count the tries.
await sha256("abc") // "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
    The fingerprint of a text, as 64 letters. Not for passwords.
await verify(await sign("order-7", "a long secret of yours"), "a long secret of yours") // "order-7"
    A text with a seal, so that nobody changes it on its way. Everybody can read it.
await verify("b3JkZXItNw.AAAA", "a long secret of yours") // undefined
    The text that was signed, or nothing when somebody changed it.
safeEqual("abc", "abd") // false
    Whether two secrets are the same, taking as long for a near miss as for a far one.

## requests

await measure("prices", () => fetchJson("https://example.com/prices"))
    Does something and says in the log how long it took, also when it failed. It gives what the work gives.
await sleep(1) // undefined
    Waits so many milliseconds.
await retry(async () => "here", { times: 3 }) // "here"
    Tries again when it fails.
await mapLimit([1, 2, 3], 2, async (one) => one * 2) // [2, 4, 6]
    Does something for each, so many at once. The results come in the order of the list.
memoize((name: string) => name.length, { ttl: 60_000 })("Ada") // 3
    Remembers what a function gave for the same input. A failure is not remembered. Each server remembers by itself.
debounce(() => {}, 300)() // undefined
    Waits until nobody has called it for so long, and then does it once.
withQuery("/find", { q: "red tea", page: 2, sort: undefined }) // "/find?q=red+tea&page=2"
    An address with what stands behind its `?`. What is missing stays away, and a list is there several times.
fetchJson<{ name: string }>("https://api.example/people/7", { timeout: 5000 })
    Asks another service and gives its answer. One that isn't good is an error that says which and why.
downloadText("guests.csv", "name,seat")
    Gives somebody a text as a file, in the browser.
downloadFile("plan.png", picture)
    Gives somebody a file that the page made, such as a drawing, in the browser.

## react

useForm({ name: "", news: true })
    Several fields in one place, for a form you draw yourself. `<ActionForm>` draws one by itself.
useCopy()
    Copies a text, and says for two seconds that it did.
useNow(60_000)
    This moment, looked at again each minute or as often as you say. It begins with the moment the server drew the page.
useToday()
    Today where the reader is. It changes at midnight by itself.
useDebounce(text, 300)
    A value that follows once it has been still for so long. For a search while somebody types.
useMediaQuery("(prefers-reduced-motion: reduce)")
    Whether what you ask in CSS is so, and it hears when that changes. The server doesn't know, and says no.
useIsMobile()
    Whether the screen is as narrow as a phone. What CSS can do alone is better done there.
useOnline()
    Whether the browser has a connection.
useShortcut("mod+k", openSearch)
    Calls something when its keys are pressed: `mod` is ⌘ on a Mac and Ctrl elsewhere. A letter alone stays quiet while somebody types.
useInfiniteScroll(messages.more)
    Brings more once the end of a list comes near. Give the result to an element behind the last one as its `ref`.
useSelection(guests.map((guest) => guest.id))
    Which ones of a list somebody has chosen. Those that leave the list are no longer chosen.

## react-forms

useAutosave(draft, (draft) => ask("/api/actions/save-draft", draft))
    Saves what somebody writes once they pause, and what is left when they go. What is wrong has to be thrown, as `ask` does.
useLeaveWarning(form.isChanged, "Leave without saving?")
    Asks before somebody leaves a page with something unsaved, by a link or by closing it.
const { value, set, undo, canUndo } = useUndo(drawing)
    A value whose changes can be taken back, a hundred steps far.
useSteps(["who", "when", "pay"])
    A form in several steps. When one leaves the list, such as the address of somebody who picks it up, the next one takes its place.

## react-page

useLocalStorage("side", "left")
    A value that this browser keeps, the same in all its tabs. Where nothing can be kept, it lasts as long as the page.
useSessionStorage("answer", "")
    A value that this tab keeps until it is closed, such as an answer half written. It is there again after a reload.
useInterval(() => next(), isPlaying ? 5000 : undefined)
    Calls something again and again, and stops with the page. Without a number of milliseconds it rests.
const [end, isVisible] = useVisible()
    Whether something is in sight. Give the first to an element as its `ref`. `margin` counts it in sight a little before.
const [box, { width }] = useSize()
    How large an element is, also when that changes. Both are 0 until the browser has laid it out. What CSS can do alone is better done there.
await shareLink({ title: "Summer party", url: "/party" })
    Opens what the device offers to send a page on. Where it has nothing, the address is copied. It says which of the two it was, and `false` when somebody changed their mind.
