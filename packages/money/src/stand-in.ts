import { html, safe } from "./paper.ts";
import { priceOf } from "./price.ts";
import type { Bill, Payer, Provider } from "./provider.ts";

const page = ({ title, ways, ...sum }: Bill, paid: boolean) =>
  html(`<title>Pay</title><body style="font:18px system-ui;max-width:24rem;margin:15vh auto;padding:1rem"><p>No money moves here: this page stands in for the payment company.</p>
<h1>${safe(title)}</h1><p>${priceOf(sum)}${paid ? " is paid." : ways ? `, only by ${ways.join(" or ")}` : ""}</p><form method="post">${paid ? "" : `<button name="pay" value="yes">Pay</button> `}<button name="pay" value="no">Go back</button></form>`);

const to = (location: string) => new Response(null, { status: 303, headers: { location } });

/** Kept for as long as this program runs, also when the project is loaded again. */
const pages = new Map<string, { bill: Bill; paid: boolean }>();

/** A payment company that takes no money, for while one builds and for a trial live. */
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
    const session = new URL(request.url).pathname.split("/").at(-1)!;
    const found = pages.get(session);
    // From before this program started: the link of the payment knows more.
    if (!found) return to(`/api/money/pay/${session.replace(/-\d+$/, "")}`);
    if (request.method !== "POST") return page(found.bill, found.paid);
    if ((await request.formData()).get("pay") === "yes") found.paid = true;
    return to(new URL(found.bill.back).pathname);
  },
});
