import { asProject, SawhorseError, sql } from "sawhorse";
import { earning, payment, payout, type Payout } from "./models.ts";
import { add, amountOf, priceOf, type Price } from "./price.ts";
import type { Payer } from "./provider.ts";
import { sending, sendSoon, type Send } from "./send.ts";

/** What somebody earned. */
export interface Earned {
  who: string;
  /** Less than nothing takes some away, after a refund for example. */
  price: Price;
  /** The payment it comes from: it can only be paid out once that money has arrived. */
  payment?: string;
  /** Not before this day, so that there is time to send something back. */
  free?: Date;
  reason?: string;
}
/** Writes down that a part of the money here belongs to somebody. */
export const earn = ({ price, free = new Date(), ...more }: Earned): Promise<unknown> =>
  asProject(async () => {
    const paid = more.payment ? await payment.get(more.payment) : undefined;
    if (paid && !paid.paidAt) throw new SawhorseError("conflict", "Nobody has paid this yet.");
    const from = new Date(paid?.arrives ?? 0) > free ? paid!.arrives! : free.toISOString();
    return earning.create({ ...more, price: priceOf(amountOf(price)), free: from });
  });

/** To whom, and where to. */
export interface PayOutOptions {
  who: string;
  /** Their account, as the company knows it. */
  to: string;
  currency: string;
}
/** Sends somebody all that is theirs and free. Nothing comes back when there is nothing to send. It leaves once this call is saved. */
export const payOut = ({ who, to, currency }: PayOutOptions): Promise<Payout | undefined> =>
  asProject(async () => {
    // Whoever comes second waits here, and then finds nothing.
    const mine = await sql<{ id: string; price: string }>(
      `select id, price from money_earning where who = $1 and payout is null and free <= now()
       and price like '% ' || $2 order by id for update`,
      [who, currency],
    );
    const price = add(`0 ${currency}`, ...mine.map((one) => one.price));
    if (amountOf(price).amount <= 0) return;
    const made = await payout.create({ who, to, price });
    const ids = mine.map(({ id }) => id);
    await sql("update money_earning set payout = $1 where id = any ($2)", [made.id, ids]);
    await sendSoon(payout, made.id);
    return made;
  });

/** Asks the company to send it. */
export const payingOut = (payer?: Payer): Send =>
  sending(
    payout,
    ({ id, to, price }) => {
      if (payer) return payer.payOut(to, amountOf(price), id);
      throw new SawhorseError("not_configured", "Say who sends it: money({ payouts: … }).");
    },
    ({ id }) => sql("update money_earning set payout = null where payout = $1", [id]),
  );
