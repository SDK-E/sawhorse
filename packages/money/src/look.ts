import { action, asProject, SawhorseError, z, type Action, type Context } from "sawhorse";
import { payment, subscription, type Payment } from "./models.ts";
import { amountOf, priceOf } from "./price.ts";
import type { Provider, Session } from "./provider.ts";
import { late, paidFor, type LateOptions, type Why } from "./subscription.ts";

type Paid = Extract<Session, { status: "paid" }>;
/** Where somebody goes from here. */
export type Way = { url?: string | undefined; back: string };
export type Look = Action<{ id: string; how: How }, Way>;
type How = "look" | "page" | "charge";
interface With {
  /** The first is for what is new. The others still know what was begun with them. */
  providers: readonly Provider[];
  url: string;
  late?: LateOptions | undefined;
  emailOf: (who: string) => Promise<string | undefined>;
}

/** Of many who hear of it at once, one writes it down. */
async function writeDown(known: Payment, { charge, amount, currency, method, arrives }: Paid) {
  const { id, price, back } = known;
  const came = priceOf({ amount, currency });
  if (came !== price)
    throw new SawhorseError("money.wrong_amount", `${id}: ${came} came, not ${price}.`);
  const paid = { status: "paid" as const, charge, arrives, paidAt: new Date().toISOString() };
  await asProject(async () => {
    const mine = await ifStill(id, paid, { status: "open" });
    if (mine && known.subscription) await paidFor(known, method);
  });
  return { back };
}
/** Of many at once, one changes it. The others get nothing. */
const ifStill = (id: string, values: object, where: object) =>
  payment.change(id, values, where).catch((error) => {
    if (!SawhorseError.is(error, "conflict")) throw error;
  });

/** The company this payment began with, or the one for what is new. */
export function companyOf(
  { id, provider }: { id: string; provider?: string | undefined },
  providers: readonly Provider[],
): Provider {
  const found = provider ? providers.find(({ name }) => name === provider) : providers[0];
  if (found) return found;
  const words = `${id} began with ${provider}. Keep it in money({ provider: […] }).`;
  throw new SawhorseError("not_configured", words);
}

/** Before anything goes outside, it is written down which attempt this is and how it is made. */
async function claim(known: Payment, how: How, why: Why, options?: LateOptions) {
  const { id, session = null, attempt, way } = known;
  const now = { session: null, way: how === "look" ? null : how };
  const mine = session
    ? await ifStill(id, { ...now, attempt: attempt + 1 }, { session, attempt, status: "open" })
    : await ifStill(id, now, { session, attempt, status: "open", way: null });
  if (mine && session && way === "charge") await late(known.subscription!, why, options);
  return mine ?? payment.get(id);
}

/** Opens the page or charges the card, as it was claimed: with the same key it is the same attempt, whoever makes it. */
async function carryOut(mine: Payment, { providers, url, emailOf }: With, { read }: Context) {
  const { id, title, price, owner, subscription: of, ways } = mine;
  const card =
    of && mine.way === "charge"
      ? await read(() => asProject(() => subscription.get(of)))
      : undefined;
  const company = card ? companyOf(card, providers) : providers[0]!;
  if (ways?.some((one) => !company.ways?.includes(one)))
    throw new SawhorseError("not_configured", `${company.name} can't hold ${id} to ${ways}.`);
  const email = owner && (await emailOf(owner));
  const back = `${url}/api/money/back/${id}`;
  const bill = { id, title, ...amountOf(price), email, back, keep: !!of, ways };
  const key = `${id}-${mine.attempt}`;
  const begun: { session: string; url?: string } = card
    ? await company.charge!(card.method!, bill, key)
    : await company.open(bill, key);
  const values = { session: begun.session, provider: company.name };
  await asProject(() => payment.change(id, values, { attempt: mine.attempt, status: "open" }));
  return begun.url;
}

/**
 * Asks the company how a payment stands, gives the page to pay it, or charges the card they left. All of it may happen any
 * number of times and in several programs at once: a payment has one living attempt, and the next only begins once the company says that one is over.
 */
export const looking = (by: With): Look => ({
  ...action({
    name: "money-look",
    description: "Asks the payment company how a payment stands",
    inputSchema: z.object({ id: z.string(), how: z.enum(["look", "page", "charge"]) }),
    retries: 2,
    async execute({ id, how }, context) {
      const known = await context.read(() => asProject(() => payment.get(id)));
      const { back, session } = known;
      if (known.status === "paid") return { back };
      const now = session ? await companyOf(known, by.providers).read(session) : undefined;
      if (now?.status === "open") return { back, url: now.url };
      if (now?.status === "paid") return writeDown(known, now);
      if (how === "look" && !now) return { back };
      const mine = await context.step("claim", () =>
        asProject(() => claim(known, how, now?.why ?? "refused", by.late)),
      );
      if (how === "look" || mine.status === "paid") return { back };
      return { back, url: await carryOut(mine, by, context) };
    },
  }),
  // Not an action of the project: it has no address of its own.
  kind: "money",
});
