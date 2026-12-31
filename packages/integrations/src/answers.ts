import { SawhorseError, type AddOn } from "sawhorse";
import { home } from "./home.ts";
import { linkOf, note, PAGE } from "./keep.ts";
import { ownerOf } from "./service.ts";
import { arrived, linkWith, revoke, wayTo, type Visit } from "./sign-in.ts";

/** A service as a page shows it to whoever asks. */
export type Account = Awaited<ReturnType<typeof all>>[number];
type Answer = NonNullable<Awaited<ReturnType<AddOn["begin"]>>["answer"]>;
type Row = Record<"id" | "service" | "owner" | "account", string> & { trouble: string | null };

const ROLES = {
  person: ["user"],
  organization: ["organization:owner", "organization:admin"],
  project: ["admin"],
};
const rowsOf = (owners: unknown[]) =>
  home().machine.rows<Row>("select * from linked_account where owner = any ($1)", [owners]);

async function all(who: string, roles: readonly string[]) {
  const services = [...home().services.values()];
  const rows = await rowsOf(services.map((one) => ownerOf(one, who)));
  return services.flatMap((one) => {
    const { name, title, whose, link } = one;
    const owner = ownerOf(one, who);
    const may = ROLES[whose].some((role) => roles.includes(role));
    if (!owner || (whose === "project" && !may)) return [];
    const row = rows.find((it) => it.service === name && it.owner === owner);
    // With a key instead of a sign-in there: what it is called, and where to find it.
    const { key, help } = "key" in link ? link : {};
    return {
      service: name,
      title,
      whose,
      may,
      key,
      help,
      account: row?.account,
      trouble: row?.trouble,
    };
  });
}

const seeOther = (location: string): Response =>
  new Response(null, { status: 303, headers: { location } });
/** A page of ours, and never one elsewhere. */
const safe = (back: string | null): string => {
  const to = new URL(back ?? PAGE, home().url);
  return to.origin === new URL(home().url).origin ? to.pathname + to.search : PAGE;
};

/** `/api/integrations`: what there is. Below it a service: `…/link` goes there, `…/back` comes from there, and what is sent links with a key or unlinks. */
export const answers: Answer = async (request, whoAsks) => {
  const { who, agent } = await whoAsks();
  // Neither an agent nor the key of a program links accounts or looks at them.
  if (!who || agent || who.startsWith("guest:"))
    throw new SawhorseError("unauthenticated", "Sign in first.");
  const text = "select unnest(sawhorse.roles($1)) as role";
  const has = await home().machine.rows<{ role: string }>(text, [who]);
  const roles = has.map(({ role }) => role);
  const { pathname, searchParams } = new URL(request.url);
  const [name, what] = pathname.split("/").slice(3);
  const accounts = await all(who, roles);
  if (!name) return Response.json(accounts);
  const service = home().services.get(name);
  if (!service || !accounts.some((one) => one.service === name && one.may))
    throw new SawhorseError("forbidden", `You can't link ${name} here.`);
  const visit = { service, who, owner: ownerOf(service, who) };
  if (what === "link") return seeOther(await wayTo(visit, safe(searchParams.get("back"))));
  if (what === "back") return seeOther(await arrived(visit, searchParams));
  if (request.method !== "POST") throw new SawhorseError("not_found", "There is nothing here.");
  const { key } = (await request.json()) as { key?: unknown };
  if (typeof key !== "string") await end(visit);
  else await linkWith(visit, { access: key.trim() });
  return Response.json(await all(who, roles));
};

async function end({ service, owner }: Visit): Promise<void> {
  const { machine } = home();
  const { name, title } = service;
  await linkOf(service, owner).then(revoke, () => {});
  const what = { service: name, owner, title };
  await machine.settled((await machine.start(note, what, { who: null })).id);
}
