import type { Action, Call } from "@sdk-e/sawhorse-core";
import { begun, did, quiet, stage, type What } from "./stage.ts";

/** Asks an address of the project: with a body it sends, without one it reads. A text goes as it is. */
export type AskAs = (
  path: string,
  body?: unknown,
  headers?: Record<string, string>,
) => Promise<Response>;

/** Asks as a browser would, and keeps its cookies. */
function browser(url: string, send: (request: Request) => Response | Promise<Response>) {
  const jar = new Map<string, string>();
  const headers = () => ({
    cookie: [...jar].map(([name, value]) => `${name}=${value}`).join("; "),
    origin: url,
    "content-type": "application/json",
  });
  const ask: AskAs = async (path, body, more) => {
    const text = typeof body === "string" ? body : JSON.stringify(body);
    const sends = body !== undefined && { method: "POST", body: text };
    const all = { ...headers(), ...more };
    const answer = await send(new Request(new URL(path, url), { headers: all, ...sends }));
    for (const line of answer.headers.getSetCookie()) {
      const [, name, value] = /^([^=]+)=([^;]*)/.exec(line)!;
      jar.set(name!, value!);
    }
    return answer;
  };
  return { ask, headers };
}

async function enter(ask: AskAs, email: string, codeOf: () => Promise<string | undefined>) {
  await ask("/api/auth/email-otp/send-verification-otp", { email, type: "sign-in" });
  await ask("/api/auth/sign-in/email-otp", { email, otp: await codeOf() });
}

/** Signs somebody in on a project that runs with `sawhorse dev`, with a role if you name one, and asks as this person. */
export async function signIn(url: string, email: string, role?: string): Promise<AskAs> {
  const { ask } = browser(url, fetch);
  await enter(ask, email, async () => {
    const { mails } = (await (await ask("/_dev/all")).json()) as { mails: string[] };
    return mails.map((mail) => mail.split(`Mail to ${email}: `)[1]?.slice(0, 6)).find(Boolean);
  });
  if (role) await ask("/_dev/role", { email, role });
  return ask;
}

/** Somebody who uses the project. */
export interface Person {
  /** What `who` and `owner` say. */
  id: string;
  /** Runs an action, an agent or your own code as this person, waits for all that follows, and gives the result. Throws when it fails. */
  run: {
    <O, G>(action: Action<any, O, G>, input?: NoInfer<G>): Promise<O>;
    <O>(work: () => Promise<O> | O): Promise<O>;
  };
  /** Starts something that waits for a person or a day. `now()` says how far it is. */
  start: <G>(
    action: Action<any, any, G>,
    input?: NoInfer<G>,
  ) => Promise<Call & { now: () => Promise<Call> }>;
  /** Says yes or no to all that waits for this person. Gives how many that were. */
  answer: (yes: boolean) => Promise<number>;
  /** Asks an address, as their browser does. */
  ask: AskAs;
}

/** Signs somebody in, with these roles. Without an address: a guest. The same address again is the same person. */
export async function person(email?: string, ...roles: string[]): Promise<Person> {
  const here = await stage();
  const { machine, answer, codeFor, whoAsks } = here;
  const { ask, headers } = browser("http://localhost", answer);
  if (email) {
    await enter(ask, email, async () => codeFor(email));
    // A test signs in more people within a minute than one address may.
    await machine.rows('delete from people."rateLimit"');
  } else await ask("/api/calls");
  if (roles.length > 0)
    await machine.rows(`update people."user" set role = $2 where email = $1`, [
      email,
      ["user", ...roles].join(),
    ]);
  // Asked again each time: whoever begins to work for an organization is somebody else from then on.
  const by = () => whoAsks(new Request("http://localhost/", { headers: headers() }));
  const one: Person = {
    id: (await by()).who!,
    ask: (...given) => ask(...given).finally(async () => (one.id = (await by()).who!)),
    run: async (what: What<any, any>, input?: unknown) => did<any>(await by(), what, input),
    async start(what, input) {
      const call = await begun(await by(), what, input);
      return { ...call, now: async () => (await machine.get(call.id))! };
    },
    async answer(yes) {
      const all = await machine.waiting(await by());
      for (const { id } of all) await machine.answer(id, yes, await by());
      await quiet(here);
      return all.length;
    },
  };
  return one;
}
