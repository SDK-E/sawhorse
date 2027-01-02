import type { Machine } from "@sdk-e/sawhorse-core";
import { createPeople, type People } from "@sdk-e/sawhorse-people";
import { addressIn } from "@sdk-e/sawhorse-core/http";
import { languageOf, visits } from "./html.ts";
import { urlOf, type FullConfig } from "./project.ts";
import { remember } from "./say.ts";
import { translatorFor } from "./words.ts";

/** Signing in, as the configuration says. In development `show` gets the mails. */
export const peopleOf = async (
  machine: Machine,
  { name, port, auth, mail, languages, addOns }: FullConfig,
  show?: (text: string) => void,
): Promise<People> => {
  const people = await createPeople({
    machine,
    name,
    auth,
    dev: Boolean(show),
    plugins: async () =>
      (await Promise.all(addOns.map((one) => one.auth?.({ url: urlOf(port) }) ?? []))).flat(),
    ways: Object.assign({}, ...addOns.map(({ ways }) => ways)),
    say: (text, headers) => translatorFor(headers && languageOf({ headers }, languages))(text),
    mail: show
      ? ({ to, subject }) => show(`Mail to ${to}: ${subject}`)
      : mail && ((one) => mail.provider({ from: mail.from, ...one })),
  });
  const find: People["whoAsks"] = async (request) => {
    for (const { asks } of addOns) {
      const found = await asks?.(request, { machine, address: addressIn(request) });
      if (found) return { ...found, cookies: [...(found.cookies ?? [])] };
    }
    const asked = await people.whoAsks(request);
    await remember(machine, asked.who, request);
    return asked;
  };
  const known = new WeakMap<Request, ReturnType<typeof find>>();
  // A page asks for many things at once, and all as the same person. Whatever isn't for a page is looked up each time.
  const whoAsks: typeof find = (request) => {
    const visit = visits.get(request);
    if (!visit) return find(request);
    if (!known.has(visit)) known.set(visit, find(request));
    return known.get(visit)!;
  };
  return { ...people, whoAsks };
};

/** In development only: gives somebody a role, to try something as them. */
async function giveRole(machine: Machine, request: Request): Promise<Response> {
  const { email, role } = (await request.json()) as { email: string; role: string };
  const text = `update people."user" set role = 'user,' || $2 where email = $1 returning email, role`;
  return Response.json(await machine.rows(text, [email, role]));
}

/** Signing in while `sawhorse dev` runs: mails are shown instead of sent, and a change of the configuration counts at once. */
export function peopleInDev(machine: Machine) {
  const mails: string[] = [];
  const show = (mail: string) => {
    mails.splice(4);
    mails.unshift(mail);
    console.log(`  ${mail}`);
  };
  let people: People;
  return {
    mails,
    show,
    take: async (config: FullConfig) => (people = await peopleOf(machine, config, show)),
    whoAsks: (request: Request): ReturnType<People["whoAsks"]> => people.whoAsks(request),
    auth: (request: Request) =>
      request.url.endsWith("/_dev/role") ? giveRole(machine, request) : people.handler(request),
  };
}
