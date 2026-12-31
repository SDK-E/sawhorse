import { asProject, SawhorseError } from "sawhorse";
import { companyOf } from "./look.ts";
import { payment, refund, type Refund } from "./models.ts";
import { above0, add, amountOf, minus, type Price } from "./price.ts";
import type { Provider } from "./provider.ts";
import { sending, sendSoon, type Send } from "./send.ts";

/** How much goes back. */
export interface RefundOptions {
  /** Left out: all that is left. */
  price?: Price;
  reason?: string;
}

/** Pays back a payment, or a part of it. Never more than came, whoever asks at the same time. It leaves once this call is saved. */
export const refundPayment = (id: string, { price, reason }: RefundOptions = {}): Promise<Refund> =>
  asProject(async () => {
    const { status, refunded, ...paid } = await payment.get(id);
    if (status !== "paid") throw new SawhorseError("conflict", "Nobody has paid this yet.");
    const left = refunded ? add(paid.price, minus(refunded)) : paid.price;
    if (amountOf(left).amount === 0)
      throw new SawhorseError("conflict", "All of it went back already.");
    const back = above0(price ?? left);
    if (amountOf(add(left, minus(back))).amount < 0)
      throw new SawhorseError("money.too_much", `Only ${left} can still go back.`);
    const now = { refunded: refunded ? add(refunded, back) : back };
    await payment.change(id, now, { refunded: refunded ?? null });
    const made = await refund.create({ payment: id, price: back, ...(reason && { reason }) });
    await sendSoon(refund, made.id);
    return made;
  });

/** Asks the company it came from. */
export const refunding = (providers: readonly Provider[]): Send =>
  sending(
    refund,
    async ({ id, payment: of, price }, { read }) => {
      const paid = await read(() => asProject(() => payment.get(of)));
      return companyOf(paid, providers).refund(paid.charge!, amountOf(price), id);
    },
    async ({ payment: of, price }) => {
      const { refunded } = await payment.get(of);
      const less = { refunded: add(refunded!, minus(price)) };
      await payment.change(of, less, { refunded: refunded! });
    },
  );
