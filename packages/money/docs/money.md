# Money

Payments, subscriptions, invoices, money back, and money for others.

```sh
pnpm add @sdk-e/sawhorse-money
```

```ts
// sawhorse.config.ts
import { money } from "@sdk-e/sawhorse-money";

export default config({
  addOns: [money({ invoices: { seller: "Mill & Sons\n1 River Road\nVAT GB123" } })],
});
```

That is enough to build with: a stand-in shows a page to pay, and no money moves. Live it takes a payment company:

| | |
|---|---|
| Real money | `money({ provider: stripe() })`, from `@sdk-e/sawhorse-stripe`, or [a company of your own](#a-payment-company) |
| A trial live, where nobody is charged | `money({ provider: standIn() })`, `standIn` from `@sdk-e/sawhorse-money`. Its page says that no money moves. What was "paid" there stays written down as paid |
| Nothing named | the project doesn't start live, so that nobody gives something away by mistake |

## Take a payment: checkout

`checkout()` works in any action and only writes a record, so it is saved together with the order, or not at all.

```ts
const { url } = await checkout({ title: "Handbook", price: "29 EUR", reference: order.id, back: `/orders/${order.id}` });
```

Send people to `url`, on a page or in a mail. It leads to the payment company, and still works when the page there is over. When it is paid, a listener of yours hears it, once:

```ts
listener({ name: "order-paid", on: payment.changed("status"), execute: ({ record }) => ship(record.reference) });
```

`payment` is a model: each person sees their own, and only this package changes it. What was paid isn't taken back by `undo`, and stays when a person is forgotten, without the name.

### Only in some ways

A card can cost more than a small share brings in. `ways` holds one payment to what you accept for it:

```ts
await checkout({ title: "Our share", price: "36 EUR", ways: ["bank"], reference: order.id });
```

`"bank"` is straight from a bank account, by transfer or debit, `"card"` any card. Left out, people choose among all that the company has. A debit can take days: until the money is there, the payment stays `open`. When the company can't hold its page to that (`ways` of a provider says which it can), nothing opens, rather than a page that takes everything.

## Pay back

```ts
await refundPayment(paymentId, { price: "9.50 EUR", reason: "One was broken" });
```

Without a price, all that is left goes back. Never more than came, whoever asks at the same time. `refund.changed("status")` says how it ended: `done`, or `failed` when the company refuses; then it can be asked for again. Pay back here and not on the company's own pages, or this package doesn't know.

## Invoices

With `invoices` in the configuration, every payment gets an invoice when it is paid, and money that goes back a credit note.

```ts
await checkout({
  title: "Desk",
  lines: [
    { title: "Desk", price: "120 EUR", tax: 20 },
    { title: "Book", price: "10.55 EUR", quantity: 3, tax: 5.5 },
    { title: "Welcome", price: "-20 EUR", tax: 20 },
  ],
  buyer: "Ana Lee\n2 Hill Street",
});
```

- One line only: `price` and `tax` are enough.
- Prices have the tax in them. `taxOnTop: true` says that they don't.
- `invoice: "now"` writes it at once, to be paid later. The page has a link to pay.
- `note` is for what has to stand there, such as why there is no tax.
- `prefix`, `timeZone`, `language` and `words` say how it looks: `words: { Invoice: "Facture" }`.

Numbers look like `SHOP-2027-0001`, begin again each year, and have no gap. An invoice is never changed, removed or forgotten. `invoice` is a model, and `/api/money/invoice/<id>` a page to print, both for whoever may see the payment.

This package counts and adds up. Which rate of tax is right, and what your country wants to see on an invoice, is yours to say.

## Subscriptions

```ts
const { url } = await subscribe({ plan: "pro", title: "Pro", price: "9 EUR", every: "month", trial: 14 });
```

Send them to `url`. It begins when the first payment came, or at once with `trial` (days, once for each person and plan). In any action, `await subscribed("pro")` says whether whoever asks has it now. `every` is `"month"`, `"year"`, `"3 months"`, `"2 weeks"`.

`subscription` is a model: `on: subscription.changed("status")` hears when one begins, is `late` or `ended`; `until` says up to when it is paid, and `next` when something happens again.

- This project decides when a renewal is due, not the payment company. So it is the same with every company, and moving to another one changes nothing.
- Periods are counted from the first day: from 31 January to 28 February, then 31 March. `timeZone` says whose midnight counts.
- What was missed while no program ran is charged once, for the period that holds today.
- `changeSubscription(id, { price, plan, every })` counts from the next period on. An upgrade at once: sell the difference with `checkout()`.
- `changeSubscription(id, { ends: "later" })` lets it run out, `"now"` ends it at once, `"never"` takes that back.
- Somebody without a card, after a trial for example, gets a link to pay.

When the money doesn't come, the subscription is `late` and still counts. It is tried again after 1, 3 and 5 days, and each time the person hears of it with a link where they can pay with another card. When the bank wants a yes from the person, nothing is charged again without them: they only get the link. After the last try it ends. A link paid after the end makes it go on. All of that is yours to say:

```ts
money({
  provider: yours,
  late: {
    tries: [2, 7],
    unpaid: "wait",
    tell: (why, { title }) => ({ title, text: WORDS[why] }), // "refused", "confirm", "asked", "ended"
  },
});
```

Changing the card without paying, and a mail before a yearly renewal, are not built in. The second is a job of yours over `subscription.list({ where: { every: "year", next: { below: inTenDays } } })`.

### Limits and credits

A plan's limits are yours, with what is there. Count what you have to count anyway:

```ts
const LIMITS = { free: 3, pro: 100 };
if ((await project.count({ owner: who })) >= LIMITS[(await subscribed("pro")) ? "pro" : "free"])
  throw new SawhorseError("limit", "Your plan has no room for another project.");
```

For credits, keep a model of what was added and used, `credit` with `person` and `amount`: add to it in the listener that hears a payment, and take from it in the action that uses them. To be sure that two at once don't use the same credit, keep the rest on one record and change it only while it is still what you read: `wallet.change(id, { rest: rest - 1 }, { rest })`.

## In a test

`checkout()` and `subscribe()` give a `url`. `pay` opens it as somebody in a browser does, presses "Pay" and comes back:

```ts
import { pay } from "@sdk-e/sawhorse-money/test";

test("who paid gets the book, once", async () => {
  const ana = await person("ana@shop.example");
  const { url } = await ana.run(buy, { book: "Tides" });
  await pay(ana, url);
  await pay(ana, url); // a second press changes nothing
  expect(await ana.run(() => order.list())).toMatchObject([{ state: "paid" }]);
});
```

`pay(ana, url, { pays: false })` goes back without paying. `travel("32 days")` from `"sawhorse/test"` brings the next renewal.

## Money that belongs to others

For a place where others sell, or a shop with partners. Write down what is theirs when it is paid, and send it when they ask or once a week.

```ts
await earn({ who: seller, price: "24.65 EUR", payment: record.id, free: inFourteenDays });
await earn({ who: seller, price: "-24.65 EUR", reason: "The buyer sent it back" });

const sent = await payOut({ who: seller, to: "their account at the company", currency: "EUR" });
```

- What you keep is what you don't write down: there is no fee to set.
- `payOut` takes everything of theirs that is free in this currency, into one payout. Nothing comes back when there is nothing to send. What is less than nothing is taken off the next time.
- With `payment`, nothing is sent before that money has arrived at the company, and never before `free`.
- `earning` and `payout` are models, and each person sees their own. `on: payout.changed("status")` says how it ended: `done`, or `failed` when the company refuses. Then all of it can be paid out again.
- `add("1.10 EUR", "2.20 EUR")` adds prices without losing a cent.
- A payout that a bank sends back days later is not noticed here. Write it down with `earn()` again.

`money({ payouts: theirs })` says which company sends it. It can be another one than the one people pay with. Whether you may hold money for others at all is a question of law in most countries. Companies made for that hold it for you: ask yours.

## On a page

The models can be named on a page, `useList(payment)`, and a browser gets only what they hold, nothing of this package's code. Everything else here belongs in actions.

## A payment company

The company calls `https://your-address/api/webhooks/money-<its name>`. What it says is only a reason to ask it. A call that gets lost is made up for within ten minutes.

Another company later: name the new one first and keep the old, `provider: [newOne, oldOne]`. What began with the old one ends there.

Any company with a page to pay on is enough for single payments. A subscription that renews by itself needs one that keeps a card and lets the project charge it when it wants: Stripe, Adyen and Mollie describe that; Polar has it as a preview. In what Paddle describes we found it only for subscriptions that Paddle runs, so here it serves for single payments, and subscribers get a link each time.

A company that sends money is a `Payer`, with one function. A company of your own to pay with is a `Provider`: open a page, read it, pay back, charge a card again if it can, and say whether a notice is really theirs. The comments on the type say what each has to hold.

### Write one

It is a package of its own, so nothing here changes. This package brings the test that every one of them has to pass: the same key opens one page, charges, pays back and sends once, no more goes back than came, and a notice without their sign counts for nothing.

```ts
import { checkProvider } from "@sdk-e/sawhorse-money/check";

test("it never takes or gives twice", () =>
  checkProvider({
    provider: mine(),
    pay: (session) => theirs.pay(session), // somebody pays on that page
    moved: () => ({ taken: theirs.taken, given: theirs.given }), // in cents, as the company counts it
    to: "an account they know",
  }));
```

`theirs` is a company that you play yourself in the test, or their own place for trying things. What isn't right is thrown, in words. Two answers can't be tried this way and are yours to test: a card that is refused, and a bank that wants a yes from the person (`why: "refused"` and `why: "confirm"`).

`@sdk-e/sawhorse-stripe` is the first one. It was written from Stripe's documentation, and never tried against Stripe itself.
