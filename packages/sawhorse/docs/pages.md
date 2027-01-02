# Pages

What people see. The path of a file in `src/pages` is its address: `index.tsx` is `/`, `about.tsx` is `/about`, `orders/[id].tsx` is `/orders/7`. `orders/new.tsx` beside it is found first.

```tsx
// src/pages/orders/[id].tsx
import { Chat, Page } from "sawhorse/react";
import { librarian } from "../../agents/librarian.ts";

export default function Order({ params }: { params: { id: string } }) {
  return (
    <Page title={`Order ${params.id}`}>
      <Chat agent={librarian} label="Ask about this order" />
    </Page>
  );
}
```

It is React. The server draws each page first, as this visitor may see it, and the browser goes on with it. A page may import an agent or an action, but the browser only gets its name and its fields: what is in `execute`, and all it imports, stays on the server. Any other export of such a file isn't there for a page: what both need goes in a file elsewhere, such as `src/parts`.

**A text is a page too.** `src/pages/terms.md` is `/terms`, without a line of code. Its headings can be linked to, as in `/terms#who-we-are`.

```md
---
title: Our terms
description: What we promise, and what we ask of you
---

## Who we are

A shop in **Lyon** that repairs what others throw away.
```

Elsewhere, as in `src/parts/promise.md`, it is a part: `import Promise, { about } from "../parts/promise.md"`, then `<Promise />` and `about.title`. The browser gets the finished text and no reader of Markdown.

**Around every page.** `src/pages/layout.tsx` stands around all pages of yours: a menu, one look for all, whatever they have in common. It has no address. `/sign-in` and most pages of add-ons stay without it. For a page to sign in with your menu and your look, one line is enough: `sawhorse docs sign-in`, "On a page".

```tsx
// src/pages/layout.tsx
import type { ReactNode } from "react";
import { AppShell, useUnread, useUser } from "sawhorse/react";

export default function Layout({ children }: { children: ReactNode }) {
  const user = useUser();
  const items = [
    { label: "Orders", href: "/" },
    { label: "Told", href: "/inbox", count: useUnread() },
    ...(user?.roles.includes("admin") ? [{ label: "Office", href: "/office" }] : []),
  ];
  return <AppShell name="Workshop" items={items}>{children}</AppShell>;
}
```

A pressed link, and back and forward, change only the page inside it: a call, a live list or a half-written text in the layout goes on. The page itself begins anew, also with another `?…`. In code of your own it is `navigation.navigate("/orders", { info: "page" })`; `location.assign("/orders")` loads everything anew, as signing in and out do. So do links to `/sign-in` and to pages of add-ons, and browsers from before 2026.

A drawn page can be used before its script is there. What somebody types, presses, sends or chooses in that moment is kept and done once, in order, as soon as the page lives, if the element still stands there. What must never come from such a press, as a signature, is shown only once the page lives, or asks for `event.nativeEvent.isTrusted`.

While the server draws a page it asks for all that the page needs side by side, four things at a time, so ten lists take about as long as three. It goes through the page once without answers, as a browser does, and again when they are there. Only what is made from an answer, such as the address of a team that stands in a booking, has to wait for it. It remembers what each address asked for, so the next time it asks first and goes through once.

What a page asks must be the same each time it is drawn. With `new Date()` in it, every answer draws the page again and it asks for another moment, without end: it stops after a while and says so in the console. `useNow()` and `useToday()` stand still while a page is drawn.

The next page arrives whole, with its lists and what it asked: the server is asked for it as soon as somebody reaches for its link, and the old page stays until it is there, at most a second.

`<ThemeProvider theme={…}>` around it gives all of them one look, `strings` other words.

## Found by search engines

Whoever has no script, such as a search engine, gets the page with its words: the title, the lists of `useList`, who is signed in. Nothing has to be switched on. A map of all pages for them, `robots.txt` and feeds: `sawhorse docs seo`.

```tsx
// src/pages/read/[slug].tsx
import { NotFound, Page, Text, useList } from "sawhorse/react";
import { article } from "../../models/article.ts";

export default function Read({ params: { slug } }: { params: { slug: string } }) {
  const { rows: [one], loading } = useList(article, { where: { slug } });
  if (!one) return loading ? <Page /> : <NotFound />;
  return (
    <Page title={one.title} description={one.summary}>
      <meta property="og:title" content={one.title} />
      <Text>{one.body}</Text>
    </Page>
  );
}
```

`description` is what stands under the title in a search. `<NotFound />` says that there is nothing here, and the server answers 404. `<title>`, `<meta>` and `<link>` may stand anywhere: they go where they belong. `useAsk("/api/actions/prices")` gives what an address of the server answers: `undefined` until it is known, `null` when there is nothing or it isn't for this person. It is in the drawn page too. An empty address asks for nothing. It is asked for once; `useAsk(path, { again: [order, payment] })` asks again when somebody changes a record of these models, so the numbers on a page stay right. The answer before stays until then, and while changes keep coming it is asked for once a second at most. Only addresses under `/api` answer while a page is drawn, never another page, and one page may ask for 300 things: past that it is sent undrawn, and the log says which address was the last.

## An address with nothing behind it

It gets a plain page in the frame of your project, with status 404. Write your own in `src/pages/not-found.tsx`; one in a folder, such as `src/pages/shop/not-found.tsx`, is for the addresses below `/shop`.

```tsx
// src/pages/not-found.tsx
import { Button, NotFound } from "sawhorse/react";

export default () => (
  <NotFound title="We looked everywhere">
    <Button href="/">Back to the start</Button>
  </NotFound>
);
```

For a record that is gone, a page can show the same one: `import Gone from "../not-found.tsx"`, and `return <Gone />`.

## Until it is here

What `useList` and `useRecord` give changes by itself when anybody changes it: there is no websocket to write and nothing to ask for again. What a page asks for is on its way, here, empty, or refused. `LoadState` draws what belongs to each, and your own code only meets what is here:

```tsx
import { LoadState, Page, useList, useRecord } from "sawhorse/react";
import { order } from "../../models/order.ts";
import { line } from "../../models/line.ts";

export default function Order({ params }: { params: { id: string } }) {
  const lines = useList(line, { where: { order: params.id } });
  return (
    <LoadState of={useRecord(order, params.id)} title="Your order">
      {(order) => (
        <Page title={order.name}>
          <LoadState of={lines} empty="Nothing in it yet.">
            {(rows) => rows.map(({ id, name }) => <p key={id}>{name}</p>)}
          </LoadState>
        </Page>
      )}
    </LoadState>
  );
}
```

`of` is what `useRecord`, `useAsk` or `useList` gave. Where one thing isn't there and you say no `empty`, the page is `<NotFound />` with status 404, so for a small part of a page say `empty`. A list that was refused says why, with a button to try again. `Table` and `List` take `empty` themselves.

## What only a browser has

`window`, `document` or the size of the screen belong in `useEffect` or in a press. A page that asks for it while it is drawn arrives empty and is drawn in the browser; the server's output says which one, once. What differs between the two, such as the hour in another country, is drawn anew in the browser.

## Parts

All from `"sawhorse/react"`.

| | |
|---|---|
| `<Page title description intro aside back wide theme>` | a page with its title, in the look of the project |
| `<NotFound>` | instead of a page, for a record that is gone |
| `<Chat agent label suggestions>` | a conversation: it shows what the agent does, asks before what needs a yes, can be stopped or told more, and goes on after a reload. `suggestions` are questions to press instead of writing |
| `useRecord(model, id)` | one record: `undefined` until it is here, `null` when there is none. `useRecord(model, { name })` finds it by its fields. More hooks: `sawhorse docs helpers` |
| `useList(model, { where, with, order, limit })` | `{ rows, loading, error, more, sort, filter }` for a list of your own, and all of it for `<Table of={…}>`: the records this person may see, always as they are now, also after the phone was without a net. `useList(tool, {}, { inAddress: true })` keeps in the address how somebody sorts and filters: it is still so after a reload and on the way back, and the address can be sent to others. Parts of a page that show the same list ask for it once. It brings 100, or your `limit`. Are there more, then `more()` brings the next ones, and at the end it is `undefined`: `<List more={tools.more}>` draws the button. With `limit: Infinity`, or any above 500, all of them come one piece after the other, and `loading` is true until the last is there: wait for it before you use them. Above 50,000 you get an `error`. For a sum or a count, ask for `useGroups` and not for the records. `where: { id: ids }` may name thousands. `sort("-born")` orders them anew, and `filter({ name: { has: "an" } })` shows some, for buttons of your own. See `sawhorse docs models` |
| `useGroups(model, { by, sum, where, zone })` | `{ groups, loading, error }`: counts and sums of the records this person may see, added up in the database and always as they are now. `useGroups(sale, { by: "paidOn:month", sum: "price" })`. A chart draws them, see `sawhorse docs charts`. What `by` and `sum` may be: `sawhorse docs models` |
| `<History of id who>` | what became of a record, and who did it. See `sawhorse docs models` |
| `<ActionForm action values hidden onDone>` | the form of an action, made from its `inputSchema`. What the server refuses stands at its field. `values={{ boat: id }} hidden={["boat"]}` sends what the page knows at the moment of the press. What stands in the other fields at first comes from `values` too. `variant="ghost"` makes its button a quiet one |
| `<Table of columns actions href>` | the rows of `useList`, and a button for the next ones when there are more than 100. A press on the head of a column sorts by it. `filters={["name", "kind"]}` puts fields above it: a text is searched in, one of a few is picked, days and numbers go from one to another. All of it is asked of the server, so it counts for every record, not only for those on the page. What `where` decides can't be filtered away. Text, dates and states stand at the start of their column, numbers and amounts at the end: a column of your own says it with `end: true` or `end: false`. With a `limit` of your own there is no button and no sorting, until you say `more={tools.more}`. `columns={["name", "price"]}` picks some. `actions={[changeTool, removeTool]}` stand in each row and open their form with what is there; each takes the `id`. As a function they differ: `actions={(tool) => (tool.out ? [] : [lendTool])}`. `forMany={[removeTool]}` is for several at once: a tick before each row, and these below them. The form is filled in once, and the action runs for one `id` after the other until one is refused; that one and those after it stay ticked |
| `<SortableList label items onMove>` | lines one puts in an order, with a mouse, a finger or the keys: `<SortableList label="Steps" items={steps} onMove={(ids) => order.run({ ids })}>{(step) => <ListItem key={step.id} id={step.id} title={step.name} />}</SortableList>`. The action keeps the place of each in a field of its own |
| `<LoadState of title empty>` | what was asked for once it is here, see above |
| `useWriter()` | writes a value as people read it: `write(price, "money", "EUR")`, `write("2027-05-01")` |
| `<FieldOf field value onChange error>` | one field of such a form, for a form of your own: `field` is `{ name, label, type }` |
| `useAction(action)` | `{ run, loading, status, error }` for a button of your own, below |
| `useUser()` | who is signed in: `{ id, email, name, roles }`, `null` for a guest. See `sawhorse docs sign-in` |
| `<Inbox>` `<NotificationSettings kinds chats>` `useUnread()` | what this person was told, and how they want to be told. See `sawhorse docs messages` |
| `<Waiting>` | all that waits for this person's yes, with the buttons, also as somebody with a role. Nothing while nothing waits |
| `usePath()` | the path of the page, such as `/orders/7`, also while the server draws it: for a layout that shows some pages to everybody |
| `useSearchParams()` | what stands after the question mark, also while the server draws the page: on `/orders?town=Lyon`, `useSearchParams().get("town")` is `"Lyon"`. With `location.search` the page would arrive without it |
| `useSearchParam("town", "")` | one value in the address, to read and to write: `const [town, setTown] = …`. For tabs, filters and searches that should still be there after a reload. A number stays a number: `useSearchParam("page", 1)` |
| `ask(path, body)` | asks an address of the server; without `body` it reads. An error has the server's words |
| `AppShell` `Column` `Row` `Section` `Card` `Heading` `Text` | to lay out. `<AppShell name="Workshop" logo={<Logo />} items={items}>`: both stand in the menu, and above the page on a phone. `<Text unseen>` is for those who hear the page |
| `List` `ListItem` `Table` `DescriptionList` `EmptyState` `StatusText` `Banner` | to show |
| `<DarkModePicker>` `<LanguagePicker>` | let a visitor choose light or dark, and their language. Both are kept for the next time |
| `TextField` `NumberField` `DatePicker` `Select` `Checkbox` | to fill in |
| `Button` `ConfirmButtons` `Menu` `Sheet` | to press |
| `<AgentChoices agent>` | what this person lets an agent do: allow, ask, never |
| `ChatMessage` `ChatInput` `AgentActivity` | for a conversation you build yourself |

`sawhorse docs parts` shows them with what they take, and where to copy charts, a board, steps, a switch and more. HTML, a CSS file (`import "./shop.css"`) and any other React library work beside them.

`/sign-in` is there without a file. `export { default } from "sawhorse/sign-in"` in `src/pages/sign-in.tsx` puts it into your layout, and any other page there takes its place.

`<ActionForm action={addTool} />` is a whole form. For a button of your own, or an action that gives something back:

```tsx
// src/pages/quote.tsx
import { useState } from "react";
import { Button, NumberField, Page, Text, useAction } from "sawhorse/react";
import { quoteDelivery } from "../actions/quote-delivery.ts";

export default function Quote() {
  const [kilometres, setKilometres] = useState<number | null>(null);
  const [cents, setCents] = useState<number>();
  const { run, loading, status } = useAction(quoteDelivery);
  const press = async () => setCents((await run({ kilometres: kilometres ?? 0 }))?.cents);
  return (
    <Page title="What does it cost?">
      <NumberField label="Distance" value={kilometres} onChange={setKilometres} unit="km" />
      <Button loading={loading} status={status} onPress={() => void press()}>Ask</Button>
      {cents !== undefined && <Text>{cents / 100} euros</Text>}
    </Page>
  );
}
```

`run` knows what the action takes and gives. When it fails nothing is thrown: `run` gives `undefined`, and `status` has the server's words for the button. The same when somebody has to say yes first. An action that went well and has nothing to say gives `null`, so `if ((await run({ id })) !== undefined)` means that it is done. `error` is the error itself.

Often a form is shorter than a button of your own. Without a field to fill in it is only its button, with the server's words below and an end: `<ActionForm action={removeTool} values={{ id }} hidden={["id"]} label="Remove it" onDone={goHome} />`.

**One field drawn your own way**, and the rest of the form as it is: give the field a kind, and say how it looks.

```tsx
// src/actions/rate-book.ts: stars: z.number().int().min(1).max(5).meta({ kind: "stars" })
import { FieldKinds } from "sawhorse/react";

const stars = { form: StarsField, show: Stars }; // form gets { field, value, error, onChange }, show gets { field, value }

<FieldKinds value={{ stars }}>
  <ActionForm action={rateBook} />
</FieldKinds>;
```

Around everything in `layout.tsx` it counts on all pages. In a model, a kind of your own is kept as text: give it to texts only. What more a kind can do: "A kind of field of its own" in `sawhorse docs add-ons`.

## In several languages

Put `fr.ts` beside `en.ts` in `src/words`, and the pages speak French at `/fr/…` and for whoever reads French. All of it: `docs/languages.md`. To change the few words the parts say in one language only: `src/words/en.json`.

## Your own look

`<Page theme={{ light: { accent: "#0a7d4f" }, radius: { button: 99 } }}>` changes colors, letters, corners and sizes everywhere below it. Put it in a component of your own and use that on every page.

**Light and dark.** Every page has both, `theme.light` and `theme.dark`, and follows the device. `<DarkModePicker />` lets a visitor choose for themselves: light, dark, or as the device. It changes at once and is kept for a year in this browser, in the cookie `shade`, so the server already draws the next page that way and nothing flashes. `<Page theme={…}>` in a `<ThemeProvider dark>` stays dark, whatever anybody chose. Colors of your own follow when you write both: `color: light-dark(#111, #eee)`. Styles that are all your own, without a `Page`, do so as well: put the picker into a `<ThemeProvider>`, and write `:root { color-scheme: light dark }`. `@media (prefers-color-scheme)` only knows the device.

Pictures and other files that are served as they are go in `public/`.
