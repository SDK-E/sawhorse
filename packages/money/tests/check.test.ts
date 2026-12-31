import { afterAll, beforeAll, expect, test } from "vitest";
import { checkProvider } from "../src/check.ts";
import type { Payer, Provider } from "../src/index.ts";
import { company, plugIn } from "./company.ts";

let theirs: Awaited<ReturnType<typeof company>>;
beforeAll(async () => void (theirs = await company()));
afterAll(() => theirs.close());
const total = (all: Iterable<{ amount: number }>) =>
  [...all].reduce((sum, { amount }) => sum + amount, 0);

/** A plug-in, checked against the company in the state it is in by now. */
const checked = (change: Partial<Provider & Payer> = {}) => {
  const [paid, back, out] = [theirs.charges, theirs.refunds, theirs.payouts];
  paid.length = 0;
  for (const kept of [theirs.pages, back, out]) kept.clear();
  return checkProvider({
    provider: { ...plugIn(theirs.url), ...change },
    pay: theirs.pay,
    moved: () => ({ taken: paid.length * 500, given: total(back.values()) + total(out.values()) }),
    to: "account",
  });
};

test("the ready test lets a right plug-in through, and names what a wrong one does", async () => {
  await checked();
  const it = plugIn(theirs.url);
  let n = 0;
  /** It forgets that it did this already. */
  const anew = (key: string) => `${key}-${++n}`;
  const wrong: [string, Partial<Provider & Payer>][] = [
    ["the same page", { open: (bill, key) => it.open(bill, anew(key)) }],
    ["what was asked", { read: async (id) => ({ ...(await it.read(id)), amount: 5 }) as never }],
    ["pays back once", { refund: (of, sum, key) => it.refund(of, sum, anew(key)) }],
    [
      "no more goes back",
      { refund: async (of, sum, key) => (await it.refund(of, sum, key), true) },
    ],
    ["charges once", { charge: (card, bill, key) => it.charge!(card, bill, anew(key)) }],
    ["sends once", { payOut: (to, sum, key) => it.payOut(to, sum, anew(key)) }],
    ["with their sign", { verify: () => true }],
  ];
  for (const [rule, change] of wrong) await expect(checked(change)).rejects.toThrow(rule);
});
