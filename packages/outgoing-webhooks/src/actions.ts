import { randomBytes } from "node:crypto";
import { action, asProject, SawhorseError, z, type Action } from "sawhorse";
import { webhookDelivery, webhookEndpoint, webhookKey } from "./models.ts";
import { isHere } from "./send.ts";
import { deliver, write } from "./tell.ts";

/** An old secret signs for so long beside the new one. */
const DAY = 86_400_000;
const MOST = 20;
const wrong = (message: string): Error => new SawhorseError("invalid_input", message);

/** While one builds, a program on the same machine may hear. */
function checkAddress(url: string, builds: boolean): void {
  const { protocol, username, password } = URL.parse(url) ?? {};
  if (protocol !== "https:" && !(protocol === "http:" && builds && isHere(url)))
    throw wrong("An address begins with https://.");
  if (username || password)
    throw wrong("No name and password in the address: the signature says who it is from.");
}

async function freshSecret(endpoint: string): Promise<string> {
  const secret = `whsec_${randomBytes(32).toString("base64")}`;
  await asProject(async () => {
    const until = new Date(Date.now() + DAY).toISOString();
    for (const { id } of await webhookKey.list({ where: { endpoint, until: null } }))
      await webhookKey.change(id, { until });
    await webhookKey.create({ endpoint, secret });
  });
  return secret;
}

type Changes = Parameters<typeof webhookEndpoint.change>[1];
interface Wishes {
  url?: string | undefined;
  events?: string[] | undefined;
  note?: string | undefined;
  shared?: boolean | undefined;
}
async function add({ url, events, note, shared }: Wishes): Promise<string> {
  if (!url) throw wrong("An address is missing.");
  if (!events) throw wrong("Pick what it shall hear.");
  if ((await webhookEndpoint.count()) >= MOST)
    throw new SawhorseError("limit_reached", `No more than ${MOST} addresses.`);
  const { id } = await webhookEndpoint.create({ url, events, note, shared });
  await freshSecret(id);
  return id;
}

const remove = action({
  name: "webhook-remove",
  description: "Removes an address that was told what happens",
  roles: ["user"],
  inputSchema: z.object({ id: z.string() }),
  execute: async ({ id }) => void (await webhookEndpoint.remove(id)),
});
const secret = action({
  name: "webhook-secret",
  description: "Shows what the letters to an address are signed with, or makes a new one",
  roles: ["user"],
  inputSchema: z.object({ id: z.string(), renew: z.boolean().default(false) }),
  execute: async ({ id, renew }) => {
    await webhookEndpoint.get(id); // throws for an address of somebody else
    if (renew) return { secret: await freshSecret(id) };
    const where = { endpoint: id, until: null };
    const [one] = await asProject(() => webhookKey.list({ where }));
    return { secret: one!.secret };
  },
});
const send = action({
  name: "webhook-send",
  description: "Sends an address something to try it, or once more what didn't arrive",
  roles: ["user"],
  limit: "60 per hour",
  inputSchema: z.object({ endpoint: z.string().optional(), delivery: z.string().optional() }),
  execute: async ({ endpoint, delivery }) => {
    if (endpoint) {
      await webhookEndpoint.get(endpoint);
      return write(endpoint, "webhook.test", { hello: "world" });
    }
    const { id, status } = await webhookDelivery.get(delivery ?? "");
    if (status === "waiting") throw wrong("This one is still on its way.");
    await asProject(async () => {
      await webhookDelivery.change(id, { status: "waiting", tries: 0, next: null });
      await deliver(id);
    });
    return id;
  },
});

/** What people do with their addresses, each with the rights of whoever does it. */
export function actionsFor(events: readonly string[], builds: boolean): Action<any>[] {
  const save = action({
    name: "webhook-save",
    description: "Adds or changes an address that is told what happens",
    roles: ["user"],
    inputSchema: z.object({
      id: z.string().optional(),
      url: z.string().max(2000).optional().meta({ title: "Address" }),
      events: z.array(z.string()).min(1).optional().meta({ title: "What it hears" }),
      note: z.string().max(200).optional(),
      shared: z.boolean().optional(),
      off: z.boolean().optional(),
    }),
    execute: async ({ id, off, ...given }) => {
      if (given.url !== undefined) checkAddress(given.url, builds);
      const unknown = given.events?.find((one) => !events.includes(one));
      if (unknown) throw wrong(`There is no "${unknown}" to hear of.`);
      if (id) {
        const how = off ? { off: "by hand" } : { off: null, failing: null };
        await webhookEndpoint.change(id, { ...given, ...(off !== undefined && how) } as Changes);
        return id;
      }
      return add(given);
    },
  });
  return [save, remove, secret, send];
}
