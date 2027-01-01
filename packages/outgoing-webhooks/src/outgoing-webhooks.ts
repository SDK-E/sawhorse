import { join } from "node:path";
import { asProject, job, listener, SawhorseError } from "sawhorse";
import type { Action, AddOn, Model } from "sawhorse";
import { actionsFor } from "./actions.ts";
import { webhookDelivery, webhookEndpoint, webhookKey } from "./models.ts";
import { delivering, listening, write } from "./tell.ts";

/** `order.created()`, `order.changed("status")`, `order.removed()`. */
export interface Happening<R = any> {
  readonly model: string;
  readonly what: "created" | "changed" | "removed";
  readonly field?: string;
  readonly record?: R;
}
/** What came of it: the record, how it was before, and who did it. */
export interface News<R = any> {
  record: R;
  before?: R;
  by: string | null;
}
/** One thing that other programs can hear of. */
export interface WebhookEvent<R = any> {
  /** When it happens: `order.changed("status")`. Left out: when you `tell` it. */
  on?: Happening<R> | readonly Happening<R>[];
  /** What people read when they pick it. Left out: its name. */
  title?: string;
  /** Only then: `({ record }) => record.status === "paid"`. */
  when?: (news: News<R>) => boolean;
  /** What is told of it. Left out: the record, with all that whoever gave the address may read. */
  data?: (record: R, news: News<R>) => unknown;
  /** Only to the addresses of these people. Needed for `removed()`: what is gone, nobody can read. */
  to?: (news: News<R>) => string | null | undefined | readonly string[];
}
/** What can be heard here, and for how long one can look up what was sent. */
export interface OutgoingWebhooksOptions {
  /** By the name that is sent, parted by dots: `{ "order.created": order.created() }`. */
  events: Readonly<Record<string, Happening | WebhookEvent>>;
  /** For how many days one can look up what was sent. Left out: 30. */
  days?: number;
}

const wholeOf = (one: Happening | WebhookEvent): WebhookEvent =>
  "what" in one ? { on: one } : one;

function checkEvent(name: string, { on, to }: WebhookEvent): void {
  if (!/^\w+(\.\w+)*$/.test(name))
    throw new SawhorseError(
      "webhooks.wrong_name",
      `"${name}" is no name for an event. Write words with dots between them: "order.paid".`,
    );
  if (!to && [on ?? []].flat().some(({ what }) => what === "removed"))
    throw new SawhorseError(
      "webhooks.to_whom",
      `"${name}" tells of a record that is gone, and nobody can look any more who may read it. Say who hears of it: to: ({ record }) => record.owner.`,
    );
}

type Seen = (who: string | null, model: string, id: string) => Promise<object | undefined>;
/** The record as each person may read it. What is gone nobody can read any more: they get it as it was, for the project named them. */
async function eyesFor({ on }: WebhookEvent, { record }: News, seen: Seen) {
  const all = [on ?? []].flat();
  const see = (who: string | null) => seen(who, all[0]!.model, record.id);
  const isGone = all.some(({ what }) => what === "removed") && !(await see(null));
  return async (who: string | null) => (isGone ? record : who && (await see(who)));
}

/** Hears of it in the project, and writes to everybody who wants to know and may. */
const hearing = (name: string, event: WebhookEvent, seen: Seen) =>
  listener({
    name: `webhooks-${name.replaceAll(/\W/g, "-")}`,
    description: `Tells other programs of ${name}`,
    on: event.on as Happening,
    execute: async (news: News, { read }) => {
      if (event.when && !event.when(news)) return 0;
      const to = event.to && [event.to(news) ?? []].flat();
      const letters: { id: string; data: unknown }[] = [];
      // Looked up as each of them, with the database let go of in between.
      const there = await read(() => listening(name, to));
      const as = await eyesFor(event, news, seen);
      for (const { id, owner } of there) {
        const record = await as(owner);
        if (record) letters.push({ id, data: event.data ? event.data(record, news) : record });
      }
      for (const { id, data } of letters) await write(id, name, data);
      return letters.length;
    },
  });

/** What was sent is kept for a while, to look up why something didn't arrive. */
const forgetting = (days: number) =>
  job({
    name: "webhooks-forget",
    description: "Forgets what was told to other programs long ago",
    schedule: "every day at 3:40",
    execute: () =>
      asProject(async () => {
        const below = new Date(Date.now() - days * 86_400_000).toISOString();
        let gone = 0;
        for await (const { id } of webhookDelivery.each({ where: { created: { below } } })) {
          await webhookDelivery.remove(id);
          gone++;
        }
        return gone;
      }),
  });

/** Other programs hear what happens here: people give an address at `/webhooks` and pick what it is told. */
export function outgoingWebhooks({ events, days = 30 }: OutgoingWebhooksOptions): AddOn {
  const all = Object.entries(events).map(([name, one]) => [name, wholeOf(one)] as const);
  for (const [name, event] of all) checkEvent(name, event);
  return {
    name: "outgoing-webhooks",
    pages: { "/webhooks": "@sdk-e/sawhorse-outgoing-webhooks/page" },
    framed: true,
    words: join(import.meta.dirname, "../words"),
    begin: ({ machine, things, url, show }) => {
      const seen: Seen = (who, name, id) => {
        const found = things().find((one) => one.kind === "model" && one.name === name);
        const model = found!.made as Model;
        return machine.read({ who }, async () => (await model.list({ where: { id } }))[0]);
      };
      return {
        things: [
          webhookEndpoint,
          webhookKey,
          webhookDelivery,
          delivering(`${url}/webhooks`, show),
          forgetting(days),
          ...all.filter(([, { on }]) => on).map(([name, one]) => hearing(name, one, seen)),
          ...actionsFor(
            all.map(([name]) => name),
            show !== undefined,
          ),
        ] as Action[],
        answer: () => Response.json(all.map(([name, { title = name }]) => ({ name, title }))),
      };
    },
  };
}
