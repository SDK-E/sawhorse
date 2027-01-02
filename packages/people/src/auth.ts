import { setTimeout as wait } from "node:timers/promises";
import type { Machine } from "@sdk-e/sawhorse-core";
import { poolOf } from "@sdk-e/sawhorse-core/part";
import { betterAuth, type BetterAuthOptions, type GenericEndpointContext } from "better-auth";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { getMigrations } from "better-auth/db/migration";
import { PostgresDialect } from "kysely";
import type { PoolClient } from "pg";
import { limitsOf, providersOf, type AuthConfig, type SendMail } from "./config.ts";
import { mayCome, mayStay, NOT_IN } from "./only.ts";
import { pluginsOf } from "./plugins.ts";
import { END_OLD_SESSION, SETUP, followText, LAST_ORGANIZATION, COUNT_MAIL } from "./tables.ts";

/** Plugins of Better Auth, which add-ons may bring. */
export type Plugins = NonNullable<BetterAuthOptions["plugins"]>;

/** What signing in needs to know of the project. */
export interface PeopleOptions {
  machine: Machine;
  /** What the project is called, for the mails. */
  name: string;
  auth?: AuthConfig | undefined;
  mail?: SendMail | undefined;
  /** Says an English sentence in the language of who sent this. */
  say?: ((text: string, headers?: Headers) => string) | undefined;
  /** The plugins that add-ons bring. Called when the first person signs in. */
  plugins?: (() => Promise<Plugins>) | undefined;
  /** What add-ons bring to signing in, for the pages: `{ companies: true }`. */
  ways?: Readonly<Record<string, boolean>> | undefined;
  /** In development: no limits, and a missing key is no error. */
  dev?: boolean;
}

type Place = { activeOrganizationId: string | null };
type Hooks = NonNullable<BetterAuthOptions["databaseHooks"]>;

/** Drops the tokens of an account at Google and the like: we only want to know who somebody is, never to act there. */
const withoutTokens = async <T extends object>(account: T) => ({
  data: { ...account, accessToken: null, refreshToken: null, idToken: null },
});

function mustBe(isIn: boolean): void {
  if (!isIn) throw new APIError("FORBIDDEN", { message: NOT_IN, code: "NOT_IN" });
}

/** Changes or refuses rows of Better Auth before they are stored. */
function hooksOf(machine: Machine, auth: AuthConfig): Hooks {
  const { roles = {}, organizations } = auth;
  // Without a proved address there is no account: else somebody could open one with another person's address and wait for them in it.
  const newUser = async (user: { email: string; emailVerified: boolean }) => {
    mustBe(await mayCome(machine, auth, user.email));
    const isTheirs = (role: string) => roles[role]!.some((one) => one.toLowerCase() === user.email);
    const role = ["user", ...Object.keys(roles).filter(isTheirs)].join(",");
    return user.emailVerified && { data: { role } };
  };
  // Signing in again on the same device ends the old session and goes on in the same organization.
  const newSession = async (
    { userId }: { userId: string },
    asked: GenericEndpointContext | null,
  ) => {
    mustBe(await mayStay(machine, auth, userId));
    const { authCookies, secret } = asked?.context ?? {};
    const token =
      authCookies && (await asked!.getSignedCookie(authCookies.sessionToken.name, secret!));
    const [old] = token ? await machine.rows<Place>(END_OLD_SESSION, [token, userId]) : [];
    if (!organizations) return { data: {} };
    const [last] = old ? [old] : await machine.rows<Place>(LAST_ORGANIZATION, [userId]);
    return { data: { activeOrganizationId: last?.activeOrganizationId ?? null } };
  };
  return {
    user: { create: { before: newUser } },
    session: { create: { before: newSession } },
    account: { create: { before: withoutTokens }, update: { before: withoutTokens } },
  };
}

type Ready = Omit<PeopleOptions, "plugins"> & { secret: string; plugins: Plugins };

/** What sends a code to an address. */
const SENDS = /^(?=.*email-otp).*(send|request|forget)-/;
/** A code could give an account a password. Without sign-in by password nobody needs one. */
const PASSWORDS = [
  "email-otp/request-password-reset",
  "email-otp/reset-password",
  "forget-password/email-otp",
];

/** One more mail to this address, or from this person, within an hour. */
async function countMail(machine: Machine, whose: string, most: number, message: string) {
  const [is] = await machine.rows<{ many: number }>(COUNT_MAIL, [whose]);
  if (is!.many > most) throw new APIError("TOO_MANY_REQUESTS", { message });
}

const INVITES = "/organization/invite-member";
type Count = { window: number; max: number };
/** Every page reads who is there and where they work, so an office behind one address would soon see empty pages. Only what somebody does is counted. */
const unlessReading = ({ method, headers }: Request, usual: Count): Count | false =>
  method === "GET" && headers.get("cookie")?.includes("sawhorse.session_token=") ? false : usual;

/** Nobody gets more mails than a person would ask for, and nobody sends more than a person would write. */
const countMails = (machine: Machine, invites: number) =>
  createAuthMiddleware(async (asked) => {
    const { path, body } = asked;
    if (path === INVITES) {
      const { user } = (await getSessionFromCtx(asked)) ?? {};
      const words = "That’s a lot of invitations. Go on in an hour.";
      await countMail(machine, `by ${user?.id}`, invites, words);
      await countMail(machine, `to ${body.email}`, 5, "They have an invitation already.");
    } else if (SENDS.test(path)) {
      const words = "Too many codes for this address. Try again in an hour.";
      await countMail(machine, body.newEmail ?? body.email, 10, words);
    }
  });

/** The options of Better Auth. There is one instance for http and one for https, because their cookies differ. */
function options(given: Ready, secure: boolean): BetterAuthOptions {
  const { machine, name, auth = {}, dev = false, secret, plugins } = given;
  const dialect = new PostgresDialect({ pool: poolOf(machine) });
  return {
    appName: name,
    logger: { level: "error" }, // it warns when APP_URL is missing, which is fine
    socialProviders: providersOf(auth, dev),
    session: { expiresIn: 60 * 60 * 24 * 30, freshAge: 0 }, // `FRESH_ONLY` in mine.ts asks for ten minutes instead
    rateLimit: {
      enabled: !dev,
      storage: "database",
      // Invitations are counted by person, below. A whole list of them goes out within seconds.
      customRules: { [INVITES]: { window: 60, max: 1000 }, "/**": unlessReading },
    },
    ...(!auth.more?.emailAndPassword?.enabled && {
      disabledPaths: PASSWORDS.map((path) => `/${path}`),
    }),
    ...auth.more,
    secret: process.env["APP_SECRET"] ?? secret,
    ...(process.env["APP_URL"] && { baseURL: process.env["APP_URL"] }),
    database: { dialect, type: "postgres", schemaName: "people" },
    advanced: {
      cookiePrefix: "sawhorse",
      useSecureCookies: secure,
      disableOriginCheck: false,
      // Every list of Better Auth ends here, and its own number is 100.
      database: { defaultFindManyLimit: limitsOf(auth).members },
    },
    databaseHooks: hooksOf(machine, auth),
    hooks: dev ? {} : { before: countMails(machine, limitsOf(auth).invitesPerHour) },
    plugins,
  };
}

/** Better Auth, with the types of what we call ourselves. */
export type Auth = ReturnType<typeof betterAuth<BetterAuthOptions>>;

let queue: Promise<unknown> = Promise.resolve();
/** Sets Better Auth up. One call after the other, because in development a project may be loaded again before the last time was over. */
export const openAuth = (given: PeopleOptions): ReturnType<typeof setUp> => {
  const next = queue.then(() => setUp(given));
  queue = next.catch(() => {});
  return next;
};

/** Waits for its turn outside the database: an index that is made beside the work waits for whoever waits inside, and then neither goes on. */
async function takeTurn(client: PoolClient): Promise<void> {
  const asked = "select pg_try_advisory_lock(7295) as mine";
  while (!(await client.query(asked)).rows[0].mine) await wait(100);
}

/** Brings the tables up to date. Gives a function for the instance with or without https. */
async function setUp(asked: PeopleOptions): Promise<(secure: boolean) => Auth> {
  const client = await poolOf(asked.machine).connect();
  try {
    await takeTurn(client);
    await client.query(SETUP);
    const { secret } = (await client.query("select secret from people.secret")).rows[0];
    const given = { ...asked, secret, plugins: await pluginsOf(asked) };
    await (await getMigrations(options(given, true))).runMigrations();
    await client.query(followText(asked.auth));
    const made: Auth[] = [];
    return (is) => (made[Number(is)] ??= betterAuth(options(given, is)));
  } finally {
    await client.query("select pg_advisory_unlock(7295)");
    client.release();
  }
}
