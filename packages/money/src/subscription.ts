/// <reference lib="esnext.temporal" />
import { asProject, job, notify, SawhorseError, type Action } from "sawhorse";
import type { Look } from "./look.ts";
import { subscription, type Payment, type Subscription } from "./models.ts";
import { askFor, asker, type CheckoutOptions } from "./payment.ts";
import type { Price } from "./price.ts";
import { refundPayment } from "./refund.ts";

type Unit = "day" | "week" | "month" | "year";
/** How long a period is. */
export type Every = Unit | `${number} ${Unit}s`;
/** The end of the period that holds `now`. Counted from the first day each time: 31 January, 28 February, 31 March. */
export function endOf(every: string, anchor: string, timeZone: string, now: string): string {
  const [, many = "1", unit] = /^(?:([1-9]\d*) )?(day|week|month|year)s?$/.exec(every) ?? [];
  if (!unit)
    throw new SawhorseError("invalid_input", `"${every}": write "month", "year" or "3 months".`);
  const first = Temporal.Instant.from(anchor).toZonedDateTimeISO(timeZone);
  for (let n = 1; ; n++) {
    const end = first.add({ [`${unit}s`]: n * Number(many) }).toInstant();
    if (Temporal.Instant.compare(end, now) > 0) return end.toString();
  }
}

/** What somebody subscribes to. */
export interface SubscribeOptions extends Pick<
  CheckoutOptions,
  "title" | "tax" | "reference" | "back" | "buyer" | "note"
> {
  /** Your name for what they get: `"pro"`. A person has each plan once. */
  plan: string;
  price: Price;
  every: Every;
  /** Days to try it for nothing, once for each person and plan. */
  trial?: number;
  /** Whose midnight and month ends count: `"Europe/Paris"`. Left out: UTC. */
  timeZone?: string;
}
const ago = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
const OVER = { status: "ended", next: null, holds: null } as const;

/** Whoever this is for pays now, and again each time. Send them to `url`. It begins when the money is there, or at once with `trial`. */
export async function subscribe({
  trial = 0,
  back = "/",
  timeZone = "UTC",
  ...what
}: SubscribeOptions) {
  const who = await asker();
  if (!who) throw new SawhorseError("unauthenticated", "Sign in first.");
  const { plan, every } = what;
  const holds = `${who} ${plan}`;
  endOf(every, ago(0), timeZone, ago(0));
  return asProject(async () => {
    const [had] = await subscription.list({ where: { owner: who, plan } });
    if (had?.status === "starting") await subscription.change(had.id, OVER);
    else if (had && had.status !== "ended")
      throw new SawhorseError("conflict", `This person has "${plan}" already.`);
    const made = await subscription.create({ ...what, back, timeZone, holds, owner: who });
    if (!trial || had) return { ...made, url: await billFor(made) };
    const until = ago(trial);
    const tried = { status: "trial", until, next: until } as const;
    return { ...(await subscription.change(made.id, tried)), url: back };
  });
}

/** One payment for the next period. */
async function billFor({ id, owner, ...one }: Subscription) {
  const { title, tax, reference, buyer, note, back } = one;
  const what = { title, price: one.price as Price, tax, reference, buyer, note, back };
  const made = await askFor(what, { owner, subscription: id });
  await subscription.change(id, { due: made.id });
  return made.url;
}

/** What can be changed. It counts from the next period on; what is paid stays paid. */
export interface SubscriptionChanges extends Partial<
  Pick<SubscribeOptions, "title" | "price" | "tax" | "every" | "buyer" | "note">
> {
  /** `"later"`: with what is paid. `"now"`: at once. `"never"`: it goes on after all. */
  ends?: "later" | "now" | "never";
}
/** Changes or ends a subscription that whoever this is for may see. */
export async function changeSubscription(
  id: string,
  { ends, ...more }: SubscriptionChanges,
): Promise<Subscription> {
  const { status, timeZone, until } = await subscription.get(id);
  if (status === "ended") throw new SawhorseError("conflict", "It has ended. Subscribe again.");
  if (more.every) endOf(more.every, ago(0), timeZone, ago(0));
  const ending = ends && { ends: ends !== "never", ...(ends === "now" && OVER) };
  return asProject(() =>
    subscription.change(id, { ...more, ...(more.every && until && { anchor: until }), ...ending }),
  );
}
/** Whether whoever this is for has this plan now. True as well while a payment is late and asked for again. */
export const subscribed = async (plan: string): Promise<boolean> =>
  (await subscription.count({
    plan,
    owner: (await asker()) ?? "",
    status: ["trial", "active", "late"],
  })) > 0;

/** What happens when money doesn't come. */
export interface LateOptions {
  /** Days until the next try, each time. Left out: 1, 3 and 5. */
  tries?: readonly number[];
  /** After the last try: `"end"` it, or `"wait"` until they pay. Left out: `"end"`. */
  unpaid?: "end" | "wait";
  /** What they are told, in your words and their language. `why`: `refused`, `confirm` when the bank wants a yes from them, `asked` when there is no card to charge. */
  tell?: (why: Why, subscription: Subscription) => { title: string; text?: string };
}
export type Why = "refused" | "confirm" | "asked" | "ended";
const WORDS: Record<Why, string> = {
  refused: "Your payment didn't go through. We try again, or pay here with another card.",
  confirm: "Your bank wants you to confirm this payment.",
  asked: "It is time to pay for the next period.",
  ended: "It has ended, because it wasn't paid. Pay here, and it goes on.",
};

/** The money for this period didn't come: another try in some days, or the end. They hear of it each time. */
export async function late(id: string, reason: Why, options: LateOptions = {}) {
  const { tries = [1, 3, 5], unpaid = "end", tell } = options;
  const [one] = await subscription.list({ where: { id, status: ["trial", "active", "late"] } });
  if (!one) return;
  const wait = tries[one.tries];
  const why = wait === undefined && unpaid === "end" ? "ended" : reason;
  const next = wait === undefined ? null : ago(wait);
  await subscription.change(id, {
    ...(why === "ended" ? OVER : { status: "late", next, tries: one.tries + 1 }),
    ...(reason === "confirm" && { method: null }),
  });
  const words = tell?.(why, one) ?? { title: one.title, text: WORDS[why] };
  const more = { url: `/api/money/pay/${one.due}`, about: `money-${id}`, required: true };
  await notify(one.owner, { ...words, ...more });
}

/** The money came: the period that holds today is paid. */
export async function paidFor({ id: due, subscription: id, provider }: Payment, method?: string) {
  const [one] = await subscription.list({ where: { id: id! } });
  if (!one) return;
  const holds = `${one.owner} ${one.plan}`;
  const now = ago(0);
  // Somebody paid an old page, and has this plan already.
  if (one.due !== due || (one.status === "ended" && (await subscription.count({ holds })) > 0))
    return void (await refundPayment(due));
  const anchor = (one.status !== "ended" && (one.anchor ?? one.until)) || now;
  const until = endOf(one.every, anchor, one.timeZone, now);
  const card = method && { method, provider };
  const paid = {
    status: "active",
    due: null,
    tries: 0,
    holds,
    anchor,
    until,
    next: until,
  } as const;
  await subscription.change(one.id, { ...paid, ...card });
}

/** Takes what is due, and asks for the money. For an hour nobody else does the same. */
async function begin(id: string, options?: LateOptions) {
  const one = await subscription.get(id);
  if (!one.next || one.next > ago(0)) return;
  if (one.ends) return void (await subscription.change(id, OVER));
  const mine = await subscription.change(id, { next: ago(1 / 24) }, { next: one.next });
  if (!mine.due) await billFor(mine);
  const { due, method } = await subscription.get(id);
  if (method) return due;
  await late(id, "asked", options);
}
/** Looks every ten minutes which ones are due. What was missed while no program ran is charged once. */
export const renewing = (look: Look, options?: LateOptions): Action<any>[] => {
  const renew: Action<{ id: string }> = {
    name: "money-renew",
    kind: "money",
    execute: async ({ id }, { step, call }) => {
      const due = await step("begin", () => asProject(() => begin(id, options)));
      if (!due) return;
      await call(look, { id: due, how: "charge" }, "charge");
      await call(look, { id: due, how: "look" }, "look");
    },
  };
  return [
    renew,
    job({
      name: "money-renewals",
      schedule: "every 10 minutes",
      execute: async (_, { read, calls }) => {
        const where = { next: { to: ago(0) } };
        const due = await read(() => subscription.list({ where, order: "next", limit: Infinity }));
        await calls(due.map(({ id }) => ({ action: renew, input: { id }, key: id })));
      },
    }),
  ];
};
