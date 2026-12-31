import Stripe from "stripe";

type Known = Record<string, any>;
type Said = { status: number; body: Known };
type Kind = "sessions" | "intents" | "refunds" | "transfers";

/** `line_items[0][price]=5` as it was before it was sent. */
const read = (body: string) => {
  const all: Known = {};
  for (const [path, value] of new URLSearchParams(body)) {
    const steps = path.split(/[[\]]+/).filter(Boolean);
    const last = steps.pop()!;
    let at = all;
    for (const step of steps) at = at[step] ??= {};
    at[last] = value;
  }
  return all;
};
const no = (status: number, error: Known): Said => ({ status, body: { error } });
const sum = (all: Known[], name = "amount") => all.reduce((so, one) => so + Number(one[name]), 0);

/** What they know, and what becomes of an order. */
const office = () => {
  const books: Record<Kind, Known[]> = { sessions: [], intents: [], refunds: [], transfers: [] };
  const state = { card: "good" as "good" | "refused" | "confirm" | "gone", down: false };
  const put = (kind: Kind, prefix: string, values: Known) => {
    const made: Known = { id: `${prefix}_${books[kind].length + 1}`, metadata: {}, ...values };
    books[kind].push(made);
    return made;
  };
  const intent = (values: Known) =>
    put("intents", "pi", {
      status: "succeeded",
      amount_received: Number(values["amount"]),
      latest_charge: { balance_transaction: { available_on: 1_800_000_000 } },
      ...values,
    });
  const yes = (body: Known): Said => ({ status: 200, body });
  const doors: Record<string, (asked: Known) => Said> = {
    "POST checkout/sessions": (asked) =>
      yes(put("sessions", "cs", { ...asked, status: "open", url: "https://pay.example" })),
    "POST payment_intents": (asked) => {
      if (state.card === "gone") return no(400, { type: "invalid_request_error" });
      if (state.card === "good") return yes(intent(asked));
      const code = state.card === "confirm" ? "authentication_required" : "card_declined";
      const error = { type: "card_error", code };
      const left = { status: "requires_payment_method", amount_received: 0 };
      return no(402, {
        ...error,
        payment_intent: intent({ ...asked, ...left, last_payment_error: error }),
      });
    },
    "POST refunds": (asked) => {
      const of = books.intents.find(({ id }) => id === asked["payment_intent"])!;
      const went = books.refunds.filter((one) => one["payment_intent"] === of["id"]);
      return sum([...went, asked]) > of["amount_received"]
        ? no(400, { type: "invalid_request_error" })
        : yes(put("refunds", "re", { ...asked, status: "pending" }));
    },
    "POST transfers": (asked) => yes(put("transfers", "tr", asked)),
  };
  return { books, state, doors, intent };
};

/** One of theirs by its number, or those that fit. */
const look = (books: Record<Kind, Known[]>, path: string, search: URLSearchParams): Known => {
  const [kind, id] = path.replace(/^(checkout\/|payment_)/, "").split("/") as [Kind, string?];
  if (id) return books[kind].find((one) => one["id"] === id)!;
  const wanted = [...search].filter(([name]) => name !== "limit");
  return { data: books[kind].filter((one) => wanted.every(([name, is]) => one[name] === is)) };
};

/**
 * Stripe as its documentation describes it, as far as this package asks it something. It shows that we read
 * the documentation this way, not that Stripe does it.
 */
export function theirs() {
  const { books, state, doors, intent } = office();
  const keys = new Map<string, Said>();
  const answer = async (to: string, { method, body, headers }: RequestInit) => {
    const { pathname, searchParams } = new URL(to);
    const path = pathname.slice(4);
    const key = new Headers(headers).get("idempotency-key") ?? crypto.randomUUID();
    const door = doors[`${method} ${path}`];
    let said = state.down ? no(500, { type: "api_error" }) : keys.get(key);
    said ??= door?.(read(String(body))) ?? { status: 200, body: look(books, path, searchParams) };
    if (door && !state.down) keys.set(key, said);
    return Response.json(said.body, { status: said.status });
  };
  return {
    books,
    state,
    /** "Keys are removed after at least 24 hours." */
    aDayLater: () => keys.clear(),
    pay(session: string) {
      const page = books.sessions.find(({ id }) => id === session)!;
      const { currency, unit_amount: amount } = page["line_items"][0].price_data;
      const keeps = page["payment_intent_data"] && { customer: "cus_1", payment_method: "pm_1" };
      const made = intent({ amount, currency, ...keeps });
      Object.assign(page, { status: "complete", payment_intent: made["id"] });
    },
    moved: () => ({
      taken: sum(books.intents, "amount_received"),
      given: sum(books.refunds) + sum(books.transfers),
    }),
    options: {
      httpClient: Stripe.createFetchHttpClient(answer as typeof fetch),
      maxNetworkRetries: 0,
    },
  };
}
