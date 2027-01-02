import { createHash, randomUUID } from "node:crypto";
import { SawhorseError } from "@sdk-e/sawhorse-core";
import { mustBeFresh, type Sender } from "@sdk-e/sawhorse-core/http";
import type { Auth, PeopleOptions } from "./auth.ts";
import { providersOf, waysOf } from "./config.ts";
import { copyOf, forgetMe, FRESH_ONLY } from "./mine.ts";
import { mayCome, mayStay, NOT_IN } from "./only.ts";
import { WHO_IS, followText, whoText } from "./tables.ts";
import { asValues, type Person, type Whom } from "./who.ts";

/** Who sent a request, and the cookies to send back. With a key, `actions` are the only ones it may call. */
export type Asked = Sender & { who: string; cookies: string[] };
/** Signing in, and who asks. */
export interface People {
  /** Everything under /api/auth/. */
  handler(request: Request): Promise<Response>;
  /** A person who signed in, a key in a person's name, or a guest. */
  whoAsks(request: Request): Promise<Asked>;
  /** Their mail address. Of a guest there is none. */
  emailOf(who: string): Promise<string | undefined>;
  /** Everybody with this role. For one like `organization:owner`, `of` is somebody in that organization. */
  having(role: string, of?: string): Promise<string[]>;
}

type For = { actions?: string[]; organization?: string } | null;
type Key = { id: string; referenceId: string; metadata: For };
/** What the plugin for keys adds to Better Auth. */
type Keys = { verifyApiKey(asked: { body: { key: string } }): Promise<{ key: Key | null }> };
type Session = { id: string; userId: string; createdAt: Date } & {
  activeOrganizationId?: string;
  impersonatedBy?: string | null;
};
type Found = Pick<Sender, "agent" | "since"> & {
  who?: string;
  user?: object;
  session?: string;
  cookies: string[];
};

type Known = { who: string; agent?: string; roles: string[] };

const GUEST = /(?:^|; )guest=([\w-]{36})(?:;|$)/;
/** The id of a guest. It is a hash of their cookie, because others can see the id and must not be able to act as this guest. */
const guestOf = (cookie: string) =>
  `guest:${createHash("sha256").update(cookie).digest("base64url").slice(0, 22)}`;

/** The address as the browser sees it, also behind a proxy. */
function publicUrl(request: Request): URL {
  const url = new URL(request.url);
  if (/^https(,|$)/.test(request.headers.get("x-forwarded-proto") ?? "")) url.protocol = "https:";
  return url;
}

/** Servers in front of us stand near, and each adds the address it saw. */
const NEAR = /^(::1$|f[cd]|(::ffff:)?(10|127|192\.168|172\.(1[6-9]|2\d|3[01]))\.)/;
/** The request as it was sent. Better Auth counts per address, and with several in the header all people would share one count. The last from afar is true: whoever sends can write anything before it. */
function asSent(request: Request): Request {
  const sent = new Request(publicUrl(request), request);
  const all = sent.headers
    .get("x-forwarded-for")
    ?.split(",")
    .map((it) => it.trim());
  if (all) sent.headers.set("x-forwarded-for", all.findLast((it) => !NEAR.test(it)) ?? all.at(-1)!);
  return sent;
}

function guestCookie(request: Request, value: string, age: number): string {
  const secure = publicUrl(request).protocol === "https:" ? "; Secure" : "";
  return `guest=${value}; Max-Age=${age}; Path=/; HttpOnly; SameSite=Lax${secure}`;
}

async function byKey(options: PeopleOptions, auth: Auth, given: string): Promise<Asked> {
  const { key } = await (auth.api as unknown as Keys).verifyApiKey({ body: { key: given } });
  if (!key) throw new SawhorseError("unauthenticated", "This key isn't good, or not any more.");
  if (!(await mayStay(options.machine, options.auth ?? {}, key.referenceId)))
    throw new SawhorseError("unauthenticated", NOT_IN);
  const { actions = [], organization } = key.metadata ?? {};
  const who = organization ? `${key.referenceId}@${organization}` : key.referenceId;
  return { who, agent: `key:${key.id}`, actions, cookies: [] };
}

/** Our own addresses below /api/auth/, which Better Auth doesn't have. */
const OWN_ANSWERS: Record<string, typeof copyOf> = { copy: copyOf, "forget-me": forgetMe };
/** Whether a request that changes something comes from a page of this project, not from another site in the same browser. */
const isFromOwnPage = (request: Request, path: string): boolean =>
  path === "copy" ||
  (request.method === "POST" &&
    request.headers.get("origin") === new URL(process.env["APP_URL"] ?? publicUrl(request)).origin);

/** Turns an error of Better Auth into the form that errors have everywhere in a project, in the language of whoever reads it. */
async function inOneForm(answer: Response, say: (text: string) => string): Promise<Response> {
  if (answer.status < 400) return answer;
  const said = await answer.json().catch(() => ({}));
  // Other programs that sign in here read it as their standard has it.
  if (typeof said.error === "string") return Response.json(said, answer);
  const { code = "unexpected", message = "It failed." } = said;
  const error = { code, message: say(message.replace("OTP", "code")) };
  return Response.json({ error }, { status: answer.status });
}

/**
 * The person with the organization they work in, unless they are no member any more, and their roles there.
 * `agent` names an admin who looks at the project as this person. They are recorded, and can't say yes for them.
 */
const ROLES_NOW = `select who, $2::text as agent, array(select distinct unnest(sawhorse.roles(who, $2))) as roles from (select case when sawhorse.roles($1) = '{}' then split_part($1, '@', 1) else $1 end as who) one`;

/** Loads Better Auth when the first person signs in, because it takes 13 MB of memory. When that fails, the next request tries again. */
async function lazyAuth(options: PeopleOptions): Promise<(request: Request) => Promise<Auth>> {
  let begun: Promise<(secure: boolean) => Auth> | undefined;
  const load = () =>
    (begun ??= import("./auth.ts").then(({ openAuth }) => openAuth(options))).catch((error) => {
      begun = undefined;
      throw error;
    });
  const { rows } = options.machine; // it tries again what had to give way to another program
  await rows(whoText(options.auth));
  const [isOld] = await rows("select 1 where to_regclass('people.session') is not null");
  // The roles in the configuration count from the start, also for people who have an account already.
  if (isOld) await rows(followText(options.auth)).catch(load);
  return async (request) => (await load())(publicUrl(request).protocol === "https:");
}

/** With `guests: false` one needs an account. In development the window and the terminal still work without. */
const isClosed = ({ auth, dev }: PeopleOptions, { url }: Request): boolean =>
  auth?.guests === false && !(dev && /^\/_dev(\/|$)/.test(new URL(url).pathname));

/** Reads who is signed in with this browser. */
const sessionReader =
  ({ machine, auth = {} }: PeopleOptions, authFor: (request: Request) => Promise<Auth>) =>
  async (request: Request): Promise<Found> => {
    if (!request.headers.get("cookie")?.includes("sawhorse.session_token=")) return { cookies: [] };
    const asked = { headers: request.headers, returnHeaders: true } as const;
    const { api } = await authFor(request);
    const { headers, response } = await api.getSession(asked);
    const cookies = headers.getSetCookie();
    if (!response) return { cookies };
    // Whoever was taken off the list is signed out, or Better Auth itself would still answer them.
    if (!(await mayCome(machine, auth, response.user.email)))
      return { cookies: (await api.signOut(asked)).headers.getSetCookie() };
    const { id, createdAt, ...session }: Session = response.session;
    const { userId, activeOrganizationId, impersonatedBy } = session;
    const at = [`${userId}@${activeOrganizationId}`, impersonatedBy && `person:${impersonatedBy}`];
    const { roles, ...me } = (await machine.rows<Known>(ROLES_NOW, at))[0]!;
    // Without `since` nothing counts as a fresh sign-in: an admin who acts as somebody can't delete their account or make keys.
    const since = impersonatedBy ? undefined : createdAt;
    return { ...me, user: { ...response.user, roles }, session: id, since, cookies };
  };

/** Who sent this from a browser. A guest who signs in keeps what they did. */
async function byCookie(options: PeopleOptions, found: Found, request: Request): Promise<Asked> {
  const { cookies, who, agent, since } = found;
  const cookie = GUEST.exec(request.headers.get("cookie") ?? "")?.[1];
  if (!who) {
    if (isClosed(options, request)) throw new SawhorseError("unauthenticated", "Sign in first.");
    const mine = cookie ?? randomUUID();
    if (!cookie) cookies.push(guestCookie(request, mine, 31_536_000));
    return { who: guestOf(mine), cookies };
  }
  if (cookie) {
    await options.machine.become(guestOf(cookie), who);
    cookies.push(guestCookie(request, "", 0));
  }
  return { who, agent, since, cookies };
}

/** Signing in for one project. Its tables are in the machine's database. */
export async function createPeople(options: PeopleOptions): Promise<People> {
  const { machine, auth: config = {}, mail, dev = false } = options;
  const providers = Object.keys({ ...providersOf(config, dev), ...config.more?.socialProviders });
  const ways = { mail: Boolean(mail), providers, ...waysOf(config, dev), ...options.ways };
  const authFor = await lazyAuth(options);
  const find = (whom: Whom) => machine.rows<Person>(WHO_IS, asValues(whom));

  const sessionOf = sessionReader(options, authFor);
  async function ours(request: Request, path: string): Promise<Response | undefined> {
    if (path !== "ways" && !FRESH_ONLY.test(path)) return undefined;
    const { user = null, session, who = "", since } = await sessionOf(request);
    if (path === "ways") return Response.json({ ...ways, user, session, place: who.split("@")[1] });
    if (!user) throw new SawhorseError("unauthenticated", "Sign in first.");
    mustBeFresh(since);
    return isFromOwnPage(request, path)
      ? OWN_ANSWERS[path]?.(machine, who.split("@")[0]!, config)
      : undefined;
  }

  return {
    emailOf: async (who) => (await find(who))[0]?.email,
    having: async (role, of) => (await find({ role, of })).map(({ id }) => id),
    async handler(request) {
      const own = await ours(request, publicUrl(request).pathname.replace("/api/auth/", ""));
      if (config.only && !own) await sessionOf(request);
      const inTheirs = (text: string) => options.say?.(text, request.headers) ?? text;
      return own ?? inOneForm(await (await authFor(request)).handler(asSent(request)), inTheirs);
    },
    async whoAsks(request) {
      const key = /^Bearer (.+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
      return key && config.apiKeys
        ? byKey(options, await authFor(request), key)
        : byCookie(options, await sessionOf(request), request);
    },
  };
}
