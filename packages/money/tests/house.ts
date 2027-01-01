import {
  action,
  asProject,
  createMachine,
  field,
  listener,
  model,
  sql,
  type Action,
  type Machine,
  type Model,
} from "@sdk-e/sawhorse-core";
import type { AddOn } from "sawhorse";
import {
  checkout,
  money,
  payment,
  earn,
  payOut,
  refundPayment,
  subscribe,
  type Provider,
} from "../src/index.ts";

type Added = Awaited<ReturnType<AddOn["begin"]>>;
type Here = Parameters<AddOn["begin"]>[0];
export const WHERE = "https://shop.example";

/** What a shop writes itself. */
const order = model({
  name: "order",
  fields: { thing: field.text(), paid: field.number().default(0) },
});
export const buy = action({
  name: "buy",
  execute: async ({
    thing,
    price,
    fails,
    ways,
  }: {
    thing: string;
    price: `${number} EUR`;
    fails?: boolean;
    ways?: ("bank" | "card")[];
  }) => {
    const { id } = await order.create({ thing });
    const back = `/orders/${id}`;
    const { url } = await checkout({ title: thing, price, reference: id, back, ways });
    if (fails) throw new Error("no");
    return { id, url };
  },
});
/** What the shop does when somebody sends it back. */
export const giveBack = action({
  name: "give-back",
  execute: ({ id, ...how }: { id: string; price?: `${number} EUR` }) => refundPayment(id, how),
});
/** Who joins pays each month. */
const join = action({
  name: "join",
  execute: () => subscribe({ plan: "pro", title: "Pro", price: "9 EUR", every: "month" }),
});
const allDue = action({
  name: "all-due",
  execute: () =>
    asProject(() => sql("update money_subscription set next = now() - interval '1 day'")),
});
/** Many small sums at once, as a night of selling brings them. */
const earnMany = action({
  name: "earn-many",
  execute: async (all: Parameters<typeof earn>[0][]) => {
    for (const one of all) await earn({ ...one, free: new Date(one.free ?? 0) });
  },
});
const withdraw = action({
  name: "withdraw",
  execute: ({ who }: { who: string }) => payOut({ who, to: `account-${who}`, currency: "EUR" }),
});
const orderPaid = listener({
  name: "order-paid",
  on: payment.changed(),
  execute: async ({ record: { reference, paidAt }, before }) =>
    reference &&
    paidAt !== before?.paidAt &&
    order.change(reference, { paid: (await order.get(reference)).paid + 1 }),
});

/** A shop with payments, put together as the framework does it. */
export async function build(
  options: Parameters<typeof money>[0] = {},
  how: { database?: string; works?: boolean; live?: boolean } = {},
) {
  const { database = "file:", works = true, live = true } = how;
  const all = new Map<string, Action | Model>();
  const add = (list: readonly (Action | Model)[]) => list.forEach((one) => all.set(one.name, one));
  const told: { to: string; title: string; text: string; url: string }[] = [];
  // The part of the framework that tells people, which only listens here.
  const tell = {
    ...action({ name: "notify", execute: (one: any) => void told.push(one) }),
    kind: "message",
  };
  add([order, buy, giveBack, join, allDue, earnMany, withdraw, orderPaid, tell]);
  const machine = await createMachine({ database, find: (name) => all.get(name) as Action });
  const added = await money(options).begin({
    machine,
    name: "Shop",
    url: WHERE,
    show: live ? undefined : () => {},
    emailOf: async (who: string) => `${who}@example.test`,
  } as unknown as Here);
  add(added.things as Action[]);
  await machine.apply([...all.values()]);
  await added.ready!();
  if (works) machine.work();
  return { machine, told, ...handsOn(machine, added, all) };
}

/** What a test does with it. */
function handsOn(machine: Machine, added: Added, all: Map<string, Action | Model>) {
  let n = 0;
  const press = async (
    made: Action | string,
    input: unknown = null,
    who: string | null = "ana",
  ) => {
    const named = typeof made === "string" ? (all.get(made) as Action) : made;
    return machine.settled((await machine.start(named, input, { who })).id);
  };
  return {
    press,
    /** Somebody opens an address of ours. */
    visit: async (path: string, body?: URLSearchParams, who = "ana") =>
      added.answer!(
        new Request(new URL(path, WHERE), body && { method: "POST", body }),
        async () => ({ who }) as never,
      ),
    /** Runs this and gives what it gave. */
    run: async (execute: Action["execute"], who: string | null = null): Promise<any> => {
      const made = action({ name: `work-${++n}`, execute });
      all.set(made.name, made);
      const { output, trouble } = await press(made, null, who);
      if (trouble) throw Object.assign(new Error(trouble), output);
      return output;
    },
    /** What a company sends us, as the framework takes it. */
    hear: async (name: string, body: string, headers = new Headers()) => {
      const door = all.get(`money-${name}`) as Action & Pick<Provider, "verify">;
      if (!(await door.verify({ body, headers }))) return "refused";
      return machine.start(door, JSON.parse(body), { who: null, key: body });
    },
  };
}
export type Shop = Awaited<ReturnType<typeof build>>;
export { order };

export const sessionIn = (answer: Response): string =>
  answer.headers.get("location")!.split("/").at(-1)!;

export async function until<T>(look: () => T | Promise<T>, ms = 5000): Promise<NonNullable<T>> {
  for (const end = Date.now() + ms; ;) {
    const found = await look();
    if (found) return found as NonNullable<T>;
    if (Date.now() > end) throw new Error(`Nothing came: ${look}`);
    await new Promise((go) => setTimeout(go, 20));
  }
}
