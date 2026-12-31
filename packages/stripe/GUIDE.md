# stripe

Stripe for `@sdk-e/sawhorse-money`. Never tried against Stripe itself: read "Try it" in `docs/stripe.md` before real money.

    addOns: [money({ provider: stripe() })]                      // people pay
    addOns: [money({ provider: stripe(), payouts: stripe() })]   // and others are paid

- `.env`: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`.
- Stripe calls `/api/webhooks/money-stripe`. Which events to switch on: `docs/stripe.md`.
