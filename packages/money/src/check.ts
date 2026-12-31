import type { Payer, Provider, Session } from "./provider.ts";

type Paid = Extract<Session, { status: "paid" }>;
/** What a test does in the place of people and of the company. */
export interface Trial {
  provider: Provider & Partial<Payer>;
  /** Somebody pays on this page. */
  pay(session: string): Promise<void> | void;
  /** What the company took and gave away so far, in cents. */
  moved(): { taken: number; given: number };
  /** The account a payout goes to. */
  to: string;
}
const twice = async <T>(work: () => Promise<T>) => [await work(), await work()] as const;
const euros = (amount: number) => ({ amount: amount * 100, currency: "EUR" });

/** What every payment company has to hold, so that nobody pays twice. A package for one calls it in a test of its own: it throws what isn't so. */
export async function checkProvider({ provider: it, pay, moved, to }: Trial) {
  const holds = (rule: string, is: unknown[], wanted: unknown[]) => {
    const [came, not] = [is, wanted].map((one) => JSON.stringify(one));
    if (came !== not) throw new Error(`${it.name}: ${rule}. ${came} came, not ${not}.`);
  };
  const bill = { id: "check", title: "Check", back: "https://a.example", keep: true, ...euros(5) };

  const [page, same] = await twice(() => it.open(bill, "check-0"));
  const fresh = await it.read(page.session);
  holds("the same key gives the same page, to be paid", [same, fresh.status], [page, "open"]);
  await pay(page.session);
  const { status, amount, currency, charge, method } = (await it.read(page.session)) as Paid;
  holds("what was paid is what was asked", [status, amount, currency], ["paid", 500, "EUR"]);
  const some = await twice(() => it.refund(charge, euros(2), "check-back"));
  holds("the same key pays back once", [some, moved()], [[true, true], { taken: 500, given: 200 }]);
  const more = await it.refund(charge, euros(4), "check-more");
  holds("no more goes back than came", [more, moved().given], [false, 200]);
  if (it.charge) {
    const [first, second] = await twice(() => it.charge!(method!, bill, "check-1"));
    const now = await it.read(first.session);
    holds("the same key charges once", [second, now.status, moved().taken], [first, "paid", 1000]);
  }
  if (it.payOut) {
    const sent = await twice(() => it.payOut!(to, euros(3), "check-out"));
    holds("the same key sends once", [sent, moved().given], [[true, true], 500]);
  }
  const heard = await it.verify({ body: "{}", headers: new Headers() });
  holds("only notices with their sign count", [heard, it.about({}) ?? 0], [false, 0]);
}
