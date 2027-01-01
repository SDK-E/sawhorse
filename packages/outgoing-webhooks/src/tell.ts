import { asProject, notify, start, type Action } from "sawhorse";
import { webhookDelivery, webhookEndpoint, webhookKey } from "./models.ts";
import { isHere, post, type Answer, type Letter } from "./send.ts";

const SECOND = 1000;
const [MINUTE, HOUR] = [60 * SECOND, 3600 * SECOND];
/** How long after each try that failed the next one comes: about three days in all, as the standard proposes. */
const WAITS = [
  5 * SECOND,
  5 * MINUTE,
  30 * MINUTE,
  2 * HOUR,
  5 * HOUR,
  10 * HOUR,
  14 * HOUR,
  20 * HOUR,
  24 * HOUR,
];
const at = (ms: number): string => new Date(Date.now() + ms).toISOString();

export const DELIVER = "webhook-deliver";
/** Only its name is needed to begin it. */
const DELIVERING = { name: DELIVER } as Action<{ id: string }>;
/** Sends it now, or later. */
export const deliver = (id: string, later = 0): Promise<string> =>
  start(DELIVERING, { id }, new Date(Date.now() + later));

/** Writes one letter for an address, and sends it once this call is saved. */
export async function write(endpoint: string, event: string, data: unknown): Promise<string> {
  const body = JSON.stringify({ type: event, timestamp: at(0), data });
  const { id } = await asProject(() => webhookDelivery.create({ endpoint, event, body }));
  await asProject(() => deliver(id));
  return id;
}

export interface Listening {
  id: string;
  owner: string | null;
}
/** Who wants to hear of this, and where. */
export const listening = (event: string, to?: string | readonly string[]): Promise<Listening[]> =>
  asProject(() =>
    webhookEndpoint.list({
      where: { events: { has: event }, off: null, ...(to && { owner: [to].flat() as string[] }) },
      limit: Infinity,
    }),
  );

/** Tells of something that is no change of a record: `tell("report.ready", { month }, { to: who })`. It goes to the addresses that these people gave for it, once this call is saved. */
export async function tell(
  event: string,
  data: unknown,
  { to }: { to: string | readonly string[] },
): Promise<void> {
  for (const { id } of await listening(event, to)) await write(id, event, data);
}

/** What is to be sent, or nothing when nobody wants it any more. */
async function letterOf(id: string): Promise<Letter | undefined> {
  const [one] = await webhookDelivery.list({ where: { id, status: "waiting" } });
  if (!one) return;
  const { url, off } = await webhookEndpoint.get(one.endpoint);
  if (off) return;
  const valid = { endpoint: one.endpoint, until: { from: at(0) } };
  const secrets = [
    ...(await webhookKey.list({ where: { endpoint: one.endpoint, until: null } })),
    ...(await webhookKey.list({ where: valid })),
  ];
  return { url, id, body: one.body, secrets: secrets.map(({ secret }) => secret) };
}

const WORDS = {
  gone: "It says that it is gone.",
  failing: "Nothing has arrived there for three days.",
};
/** Nothing goes there any more, until somebody turns it on again. */
async function turnOff(id: string, off: keyof typeof WORDS, page: string): Promise<void> {
  const { url, owner } = await webhookEndpoint.change(id, { off });
  const text = `${WORDS[off]} ${url}`;
  await notify(owner, { title: "An address gets no more webhooks", text, url: page });
}

/** Writes down how it went, and when it is tried again. */
async function note(id: string, answer: Answer, page: string): Promise<void> {
  const { endpoint, tries: before, created } = await webhookDelivery.get(id);
  const { failing } = await webhookEndpoint.get(endpoint);
  const went = { tries: before + 1, answer: answer.trouble ?? String(answer.status) };
  if (answer.status >= 200 && answer.status < 300) {
    await webhookDelivery.change(id, { ...went, status: "arrived", next: null });
    if (failing) await webhookEndpoint.change(endpoint, { failing: null });
    return;
  }
  if (!failing) await webhookEndpoint.change(endpoint, { failing: at(0) });
  const later = answer.status === 410 ? undefined : pauseAfter(before, answer);
  if (later) {
    await webhookDelivery.change(id, { ...went, next: at(later) });
    return void (await deliver(id, later));
  }
  await webhookDelivery.change(id, { ...went, status: "failed", next: null });
  if (answer.status === 410) await turnOff(endpoint, "gone", page);
  // Since the first try of this one, nothing else has arrived either.
  else if (failing && Date.parse(failing) < Date.parse(created) + HOUR)
    await turnOff(endpoint, "failing", page);
}

/** A little sooner or later for each, so that not all of them come back at once. Nothing: that was the last. */
function pauseAfter(tries: number, { wait = 0 }: Answer): number | undefined {
  const usual = WAITS[tries];
  if (!usual) return;
  return Math.max(usual * (0.9 + Math.random() / 5), Math.min(wait * SECOND, 24 * HOUR));
}

/** Sends one letter. What a program did in the middle of its death is done again: they know it by its number. */
export const delivering = (page: string, show?: (what: string) => void): Action<any> =>
  ({
    name: DELIVER,
    kind: "webhooks",
    description: "Tells an address what happened",
    execute: async ({ id }, { read, step }) => {
      const letter = await read(() => asProject(() => letterOf(id)));
      if (!letter) return "nobody wants it any more";
      const answer = await step("send", async (): Promise<Answer> => {
        if (!show || isHere(letter.url)) return post(letter, show !== undefined);
        show(`POST ${letter.url}\n\n${letter.body}`);
        return { status: 200 };
      });
      await asProject(() => note(id, answer, page));
      return answer.trouble ?? answer.status;
    },
  }) as Action<any>;
