import { html, safe } from "./paper.ts";
import { priceOf } from "./price.ts";
import type { Bill, Payer, Provider } from "./provider.ts";

const page = ({ title, ways, ...sum }: Bill) =>
  html(`<title>Pay</title><body style="font:18px system-ui;max-width:24rem;margin:15vh auto;padding:1rem"><p>No money moves here: this page stands in for the payment company.</p>
<h1>${safe(title)}</h1><p>${priceOf(sum)}${ways ? `, only by ${ways.join(" or ")}` : ""}</p><form method="post"><button name="pay" value="yes">Pay</button> <button name="pay" value="no">Go back</button></form>`);

/** Kept for as long as this program runs, also when the project is loaded again. */
const pages = new Map<string, { bill: Bill; paid: boolean }>();

/** A payment company that takes no money, for while one builds. */
export const standIn = (): Provider & Payer => ({
  name: "stand-in",
  ways: ["bank", "card"],
  open: async (bill, session) => {
    if (!pages.has(session)) pages.set(session, { bill, paid: false });
    return { session, url: `/api/money/at/stand-in/${session}` };
  },
  charge: async (_, bill, session) => {
    if (!pages.has(session)) pages.set(session, { bill, paid: true });
    return { session };
  },
  read: async (session) => {
    const found = pages.get(session);
    if (!found) return { status: "expired" };
    const { amount, currency } = found.bill;
    return found.paid
      ? { status: "paid", charge: session, amount, currency, method: "stand-in" }
      : { status: "open", url: `/api/money/at/stand-in/${session}` };
  },
  refund: async () => true,
  payOut: async () => true,
  verify: () => false,
  about: () => undefined,
  answer: async (request) => {
    const found = pages.get(new URL(request.url).pathname.split("/").at(-1)!);
    if (!found) return new Response("There is no such page.", { status: 404 });
    if (request.method !== "POST") return page(found.bill);
    if ((await request.formData()).get("pay") === "yes") found.paid = true;
    return new Response(null, {
      status: 303,
      headers: { location: new URL(found.bill.back).pathname },
    });
  },
});
