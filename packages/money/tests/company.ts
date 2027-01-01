import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { Payer, Provider } from "../src/index.ts";

interface Page {
  bill: {
    id: string;
    amount: number;
    currency: string;
    back: string;
    keep: boolean;
    ways?: string[];
  };
  status: "open" | "paid" | "expired";
  why?: "refused" | "confirm";
  card?: string;
  arrives?: string | undefined;
}
interface Letter extends Pick<Page, "bill" | "card"> {
  key: string;
  charge: string;
  to: string;
  amount: number;
}

/** What the company knows. */
const books = () => {
  const pages = new Map<string, Page>();
  const charges: string[] = [];
  const refunds = new Map<string, { charge: string; amount: number }>();
  const payouts = new Map<string, { to: string; amount: number }>();
  const state = {
    lose: 0,
    refuses: false,
    arrives: undefined as string | undefined,
    cards: {} as Record<string, "refused" | "confirm">,
  };
  const charge = (page: Page) => {
    const why = page.card && state.cards[page.card];
    if (why) return void Object.assign(page, { status: "expired", why });
    Object.assign(page, { status: "paid", arrives: state.arrives });
    charges.push(page.bill.id);
  };
  /** The same key does it once. */
  const take: Record<string, (letter: Letter) => boolean> = {
    page: ({ key, bill, card }) => {
      if (pages.has(key)) return true;
      const page: Page = { bill, status: "open", ...(card && { card }) };
      pages.set(key, page);
      if (card) charge(page);
      return true;
    },
    refund: ({ key, charge: of, amount }) => {
      const went = [...refunds.values()].filter((one) => one.charge === of);
      const left =
        pages.get(of.slice(3))!.bill.amount - went.reduce((sum, one) => sum + one.amount, 0);
      const known = refunds.get(key);
      return (
        !state.refuses && !!(known ?? (amount <= left && refunds.set(key, { charge: of, amount })))
      );
    },
    payout: ({ key, to, amount }) =>
      !state.refuses && !!(payouts.get(key) ?? payouts.set(key, { to, amount })),
  };
  return { pages, charges, refunds, payouts, state, charge, take };
};

/** A payment company in a program of its own right: it charges, whatever becomes of us. */
export async function company() {
  const { take, charge, ...known } = books();
  const { pages, charges, payouts, state } = known;
  const server: Server = createServer(async (asked, said) => {
    const what = asked.url!.slice(1);
    const pieces: Buffer[] = [];
    for await (const piece of asked) pieces.push(piece as Buffer);
    if (asked.method !== "POST") return void said.end(JSON.stringify(pages.get(what) ?? null));
    const done = take[what]!(JSON.parse(Buffer.concat(pieces).toString()));
    // It was done, and the answer never came.
    if (done && state.lose > 0) return void (state.lose--, asked.socket.destroy());
    said.end(JSON.stringify(done));
  });
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  return {
    ...known,
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    /** How often money moved. */
    moved: () => charges.length + payouts.size,
    pay: (session: string) => {
      const page = pages.get(session)!;
      if (page.status === "open") charge(page);
    },
    close: () => (server.closeAllConnections(), server.close()),
  };
}

const pageOf = (session: string) => `https://pay.example/${session}`;
/** What a plug-in for that company looks like. */
export const plugIn = (url: string, name = "company"): Provider & Payer => {
  const send = async (what: string, letter: object) =>
    (await fetch(`${url}/${what}`, { method: "POST", body: JSON.stringify(letter) })).json();
  return {
    name,
    ways: ["bank"],
    async open(bill, key) {
      await send("page", { key, bill });
      return { session: key, url: pageOf(key) };
    },
    async charge(card, bill, key) {
      const session = `${key}-card`;
      await send("page", { key: session, bill, card });
      return { session };
    },
    async read(session) {
      const page = (await (await fetch(`${url}/${session}`)).json()) as Page | null;
      if (page?.status === "open") return { status: "open", url: pageOf(session) };
      if (page?.status !== "paid")
        return { status: "expired", ...(page?.why && { why: page.why }) };
      const { amount, currency, keep } = page.bill;
      return {
        status: "paid",
        charge: `ch-${session}`,
        amount,
        currency,
        ...(keep && { method: `card-${session}` }),
        ...(page.arrives && { arrives: page.arrives }),
      };
    },
    refund: (charge, { amount }, key) => send("refund", { charge, amount, key }),
    payOut: (to, { amount }, key) => send("payout", { to, amount, key }),
    verify: ({ headers }) => headers.get("sign") === "right",
    about: (notice) => (notice as { session?: string }).session,
  };
};
