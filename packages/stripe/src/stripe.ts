import type { Payer, Provider } from "@sdk-e/sawhorse-money";
import Stripe from "stripe";

type Session = Awaited<ReturnType<Provider["read"]>>;
type Amount = Parameters<Provider["refund"]>[1];

/** Where Stripe counts otherwise than the currency does. */
const SCALE: Readonly<Record<string, number>> = { ISK: 100, UGX: 100, MGA: 0.01 };
const theirs = ({ amount, currency }: Amount) => ({
  amount: amount * (SCALE[currency] ?? 1),
  currency: currency.toLowerCase(),
});
const ours = (amount: number, currency: string): Amount => ({
  amount: amount / (SCALE[currency.toUpperCase()] ?? 1),
  currency: currency.toUpperCase(),
});
const idOf = (one: string | { id: string } | null) => (typeof one === "string" ? one : one?.id);
/** They forget a key after a day, but not what they wrote down with it. */
const withKey = <T extends { metadata: Stripe.Metadata | null }>(all: readonly T[], key: string) =>
  all.find(({ metadata }) => metadata?.["key"] === key);
const MORE = { expand: ["latest_charge.balance_transaction"] };

/** How a charge stands. */
function standing(intent: Stripe.PaymentIntent): Session {
  const { status, last_payment_error: error, latest_charge: charge, customer } = intent;
  if (status === "processing") return { status: "open" };
  if (status !== "succeeded") {
    const asks = status === "requires_action" || error?.code === "authentication_required";
    return { status: "expired", why: asks ? "confirm" : "refused" };
  }
  // MORE asked for both of them whole.
  const day = (charge as Stripe.Charge | null)?.balance_transaction as Stripe.BalanceTransaction;
  const [who, card] = [idOf(customer), idOf(intent.payment_method)];
  return {
    status: "paid",
    charge: intent.id,
    ...ours(intent.amount_received, intent.currency),
    ...(who && card && { method: `${who} ${card}` }),
    ...(day && { arrives: new Date(day.available_on * 1000).toISOString() }),
  };
}

const REFUSED = "refused";
const wrong = (error: unknown) => error instanceof Stripe.errors.StripeInvalidRequestError;
type Order = { id: string; status?: string | null };
/** Sends an order that they don't know yet. False when they refuse. What nobody knows is thrown, and asked again. */
async function order(known: Order | undefined, send: () => Promise<Order>) {
  try {
    const { status } = known ?? (await send());
    return status !== "failed" && status !== "canceled";
  } catch (error) {
    if (wrong(error)) return false;
    throw error;
  }
}
type Api = () => Stripe;

/** What each way is called there. Stripe shows those of them that are switched on and fit the currency and the person. */
const WAYS = {
  card: "card",
  bank:
    "acss_debit au_becs_debit bacs_debit nz_bank_account sepa_debit us_bank_account blik eps fpx " +
    "ideal p24 pay_by_bank payto paynow pix promptpay swish wero",
};
const named = (ways: readonly ("bank" | "card")[]) =>
  ways.flatMap(
    (one) => WAYS[one].split(" ") as Stripe.Checkout.SessionCreateParams.AllowedPaymentMethodType[],
  );

const opening =
  (api: Api): Provider["open"] =>
  async ({ id, title, back, email, keep, ways, ...sum }, idempotencyKey) => {
    const { amount: unit_amount, currency } = theirs(sum);
    const price_data = { currency, unit_amount, product_data: { name: title } };
    const page: Stripe.Checkout.SessionCreateParams = {
      mode: "payment",
      line_items: [{ quantity: 1, price_data }],
      client_reference_id: id,
      success_url: back,
      cancel_url: back,
      ...(email && { customer_email: email }),
      ...(ways && { allowed_payment_method_types: named(ways) }),
      ...(keep && {
        customer_creation: "always",
        payment_intent_data: { setup_future_usage: "off_session" },
      }),
    };
    const { id: session, url } = await api().checkout.sessions.create(page, { idempotencyKey });
    return { session, url: url! };
  };

const charging =
  (api: Api): NonNullable<Provider["charge"]> =>
  async (method, { title, ...sum }, key) => {
    const [customer, payment_method] = method.split(" ") as [string, string];
    const { paymentIntents } = api();
    const known = withKey((await paymentIntents.list({ customer, limit: 100 })).data, key);
    if (known) return { session: known.id };
    const how = { customer, payment_method, off_session: true, confirm: true };
    const what = { ...how, ...theirs(sum), description: title, metadata: { key } };
    try {
      return { session: (await paymentIntents.create(what, { idempotencyKey: key })).id };
    } catch (error) {
      const made = error instanceof Stripe.errors.StripeError && error.payment_intent;
      if (made) return { session: made.id };
      // The card is gone, for example.
      if (wrong(error)) return { session: REFUSED };
      throw error;
    }
  };

const reading =
  (api: Api): Provider["read"] =>
  async (session) => {
    if (session === REFUSED) return { status: "expired", why: "refused" };
    const { checkout, paymentIntents } = api();
    if (session.startsWith("pi_")) return standing(await paymentIntents.retrieve(session, MORE));
    const page = await checkout.sessions.retrieve(session);
    if (page.status === "open") return { status: "open", url: page.url! };
    const intent = idOf(page.payment_intent);
    if (page.status !== "complete" || !intent) return { status: "expired" };
    return standing(await paymentIntents.retrieve(intent, MORE));
  };

/**
 * Stripe: `money({ provider: stripe(), payouts: stripe() })`. `options` go to their own library.
 *
 * Written from their documentation and types. It was never tried against Stripe itself.
 */
export function stripe(options: Stripe.StripeConfig = {}): Provider & Payer {
  let made: Stripe | undefined;
  const api = () => (made ??= new Stripe(process.env["STRIPE_SECRET_KEY"]!, options));
  return {
    name: "stripe",
    settings: ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET"],
    ways: ["bank", "card"],
    open: opening(api),
    charge: charging(api),
    read: reading(api),
    async refund(payment_intent, sum, key) {
      const { refunds } = api();
      const known = withKey((await refunds.list({ payment_intent, limit: 100 })).data, key);
      const what = { payment_intent, amount: theirs(sum).amount, metadata: { key } };
      return order(known, () => refunds.create(what, { idempotencyKey: key }));
    },
    async payOut(destination, sum, key) {
      const { transfers } = api();
      const { data } = await transfers.list({ transfer_group: key });
      const what = { ...theirs(sum), destination, transfer_group: key };
      return order(data[0], () => transfers.create(what, { idempotencyKey: key }));
    },
    async verify({ body, headers }) {
      const { webhooks } = api();
      const sign = headers.get("stripe-signature") ?? "";
      return webhooks.constructEventAsync(body, sign, process.env["STRIPE_WEBHOOK_SECRET"]!).then(
        () => true,
        () => false,
      );
    },
    about: (notice) => (notice as { data?: { object?: { id?: string } } }).data?.object?.id,
  };
}
