# Stripe

**Written from Stripe's documentation and types, and never tried against Stripe itself**: there was no test key. Its tests run against a stand-in that answers as the documentation says. Before real money: put in a test key and walk through "Try it" below.

```sh
pnpm add @sdk-e/sawhorse-money @sdk-e/sawhorse-stripe
```

```ts
addOns: [money({ provider: stripe() })];
```

In `.env`: `STRIPE_SECRET_KEY`, and `STRIPE_WEBHOOK_SECRET`, which Stripe shows once you have added the address for its notices.

- **Address for notices**: `https://your-address/api/webhooks/money-stripe`
- **Switch on**: `checkout.session.completed`, `checkout.session.expired`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `payment_intent.succeeded`, `payment_intent.payment_failed`

A notice that doesn't come is made up for within ten minutes, so a payment works without them as well, only later.

## What it uses

- People pay on Stripe's own page (Checkout), with what you switched on in Stripe. No card touches your project.
- A payment with `ways: ["bank"]` or `["card"]` shows only those of them that are switched on in Stripe and fit its currency. When none is, Stripe refuses to open the page.
- A subscription keeps the card at Stripe with the first payment. Renewals are single charges of that card: your project says when, and Stripe's own subscriptions aren't used. Say in your terms that the card is kept and charged again.
- `payouts: stripe()` sends money to the Stripe account of somebody else (`acct_…`, Connect), out of your balance there. How they open that account isn't part of this.
- `stripe({ … })` hands its options to Stripe's library.

## Never twice

Every order to Stripe goes with a key. Stripe forgets a key after a day or more, so a charge, a refund and a payout are looked for at Stripe before they are sent again.

## What it doesn't do

- A refund that Stripe took and that fails days later isn't noticed here. Stripe tells you by mail.
- A payment that somebody disputes with their bank isn't noticed here either.
- Stripe has a smallest sum for a payment, such as 0.50 EUR. Below it, its page doesn't open.
- For currencies with three decimals (dinar of Kuwait and others) its documentation doesn't say how it counts. Try one before you sell in it.

## Try it, with a test key

1. Buy with the card `4242 4242 4242 4242`: the order is paid once, also when you load the page again.
2. Buy with `4000 0027 6000 3184`, which asks for a yes from the bank each time.
3. Pay back a part, then the rest.
4. Subscribe to something with `every: "day"` and the first card, and look the next day: it was charged once.
5. The same with the second card: the next day the person gets a message with a link, since the bank wants a yes from them.
