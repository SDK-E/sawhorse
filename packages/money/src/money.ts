import { asProject, job, SawhorseError, webhook, z, type AddOn } from "sawhorse";
import { invoicing, type InvoiceOptions } from "./invoice.ts";
import { looking, type Look, type Way } from "./look.ts";
import { earning, GUARD, invoice, payment, payout, refund, subscription } from "./models.ts";
import { payingOut } from "./payout.ts";
import type { Payer, Provider } from "./provider.ts";
import { paper } from "./paper.ts";
import { refunding } from "./refund.ts";
import type { Leaving, Send } from "./send.ts";
import { renewing, type LateOptions } from "./subscription.ts";
import { standIn } from "./stand-in.ts";

type Here = Parameters<AddOn["begin"]>[0];
/** What `money()` takes. */
export interface MoneyOptions {
  /** The payment company. After a change, name the new one first and keep the old: `[stripe(), other()]`. Left out: a stand-in, and only while one builds. `standIn()` named here takes its place live too, for a trial. */
  provider?: Provider | readonly Provider[];
  /** Who sends money to others. Left out: nobody, and the stand-in while one builds. */
  payouts?: Payer;
  /** Left out: no invoices. */
  invoices?: InvoiceOptions;
  /** What happens when the money for a subscription doesn't come. */
  late?: LateOptions;
}

/** What is still open, asked again: a notice can get lost. */
const again = (look: Look, leaving: readonly (readonly [Leaving, Send])[]) =>
  job({
    name: "money-look-again",
    schedule: "every 10 minutes",
    execute: async (_, { read, calls }) => {
      const where = { status: "open", session: { not: null } } as const;
      const open = await read(() => payment.list({ where, order: "created", limit: Infinity }));
      await calls(open.map(({ id }) => ({ action: look, input: { id, how: "look" }, key: id })));
      for (const [kept, action] of leaving) {
        const asked = await read(() => kept.list({ where: { status: "asked" }, limit: Infinity }));
        await calls(asked.map(({ id }) => ({ action, input: { id }, key: id })));
      }
    },
  });

/** The company calls: something moved. What it says is only a reason to ask. */
const hearing = ({ name, verify, about }: Provider, look: Look) =>
  webhook({
    name: `money-${name}`,
    inputSchema: z.unknown(),
    retries: 8,
    verify,
    async execute(notice, { read, call }) {
      const session = about(notice);
      if (!session) return;
      const [found] = await read(() =>
        asProject(() => payment.list({ where: { session, provider: name } })),
      );
      if (found) await call(look, { id: found.id, how: "look" });
    },
  });

/** Asks the company, and leads on: to where it is paid, or home from there. */
async function through(
  machine: Here["machine"],
  look: Look,
  input: { id: string; how: "page" | "look" },
) {
  const { id } = await machine.start(look, input, { who: null });
  const { status, output, trouble } = await machine.settled(id);
  if (status !== "done") {
    const { code = "provider_unavailable", ...more } = output as { code?: "not_found" };
    throw new SawhorseError(code, trouble ?? "Please try again.", more);
  }
  const { url, back } = output as Way;
  const headers = { location: (input.how === "page" && url) || back, "cache-control": "no-store" };
  return new Response(null, { status: 303, headers });
}

type Answer = NonNullable<Awaited<ReturnType<AddOn["begin"]>>["answer"]>;
/** `/api/money/pay/<id>`, `/api/money/back/<id>`, `/api/money/invoice/<id>`, and `/api/money/at/<company>`. */
const doors =
  (
    machine: Here["machine"],
    providers: readonly Provider[],
    look: Look,
    by?: InvoiceOptions,
  ): Answer =>
  async (request, whoAsks) => {
    const [what, id = ""] = new URL(request.url).pathname.split("/").slice(3);
    if (what === "pay" || what === "back")
      return through(machine, look, { id, how: what === "pay" ? "page" : "look" });
    if (what === "invoice" && by)
      return machine.read(await whoAsks(), async () => {
        const one = await invoice.get(id);
        return paper(one, await payment.get(one.payment), by);
      });
    const at = what === "at" && providers.find(({ name }) => name === id)?.answer;
    if (!at) throw new SawhorseError("not_found", "There is nothing here.");
    return at(request);
  };

/** Payments: `addOns: [money({ provider })]`. Then `checkout()` in any action. */
export function money({ provider = [], payouts, invoices, late }: MoneyOptions = {}): AddOn {
  const given = [provider].flat() as Provider[];
  return {
    name: "money",
    settings: [...given, ...(payouts ? [payouts] : [])].flatMap(({ settings = [] }) => settings),
    begin({ machine, url, emailOf, show }) {
      if (given.length === 0 && !show)
        throw new SawhorseError(
          "not_configured",
          "money() needs a payment company to go live: money({ provider: … }). For a trial without money: provider: standIn().",
        );
      const ready = [...given, payouts].every((one) =>
        (one?.settings ?? []).every((name) => process.env[name]),
      );
      const providers = given.length > 0 && (ready || !show) ? given : [standIn()];
      if (!show && providers[0]!.name === "stand-in")
        console.log(
          "Payments are a trial: nobody is charged. A company takes them with money({ provider }).",
        );
      const look = looking({ providers, url, emailOf, late });
      const payer = ready && payouts ? payouts : show ? standIn() : payouts;
      const leaving = [
        [refund, refunding(providers)],
        [payout, payingOut(payer)],
      ] as const;
      return {
        things: [
          payment,
          refund,
          invoice,
          subscription,
          ...renewing(look, late),
          ...(invoices ? invoicing(invoices) : []),
          look,
          earning,
          payout,
          ...leaving.map(([, action]) => action),
          again(look, leaving),
          ...providers.map((one) => hearing(one, look)),
        ],
        ready: () => machine.rows(GUARD),
        answer: doors(machine, providers, look, invoices),
      };
    },
  };
}
