import type { Machine } from "@sdk-e/sawhorse-core";
import { poolOf } from "@sdk-e/sawhorse-core/part";
import { betterAuth, type BetterAuthOptions, type GenericEndpointContext } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { getMigrations } from "better-auth/db/migration";
import { PostgresDialect } from "kysely";
import { providersOf, type AuthConfig, type SendMail } from "./config.ts";
import { pluginsOf } from "./plugins.ts";
import { END_OLD_SESSION, SETUP, followText, LAST_ORGANIZATION, COUNT_CODE } from "./tables.ts";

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
  /** In development: no limits, and a missing key is no error. */
  dev?: boolean;
}

type Place = { activeOrganizationId: string | null };
type Hooks = NonNullable<BetterAuthOptions["databaseHooks"]>;

/** Drops the tokens of an account at Google and the like: we only want to know who somebody is, never to act there. */
const withoutTokens = async <T extends object>(account: T) => ({
  data: { ...account, accessToken: null, refreshToken: null, idToken: null },
});

/** Changes or refuses rows of Better Auth before they are stored. */
function hooksOf(machine: Machine, { roles = {}, organizations }: AuthConfig): Hooks {
  // Without a proved address there is no account: else somebody could open one with another person's address and wait for them in it.
  const newUser = async (user: { email: string; emailVerified: boolean }) => {
    const isTheirs = (role: string) => roles[role]!.some((one) => one.toLowerCase() === user.email);
    const role = ["user", ...Object.keys(roles).filter(isTheirs)].join(",");
    return user.emailVerified && { data: { role } };
  };
  // Signing in again on the same device ends the old session and goes on in the same organization.
  const newSession = async (
    { userId }: { userId: string },
    asked: GenericEndpointContext | null,
  ) => {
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

type Count = { window: number; max: number };
/** Every page reads who is there and where they work, so an office behind one address would soon see empty pages. Only what somebody does is counted. */
const unlessReading = ({ method, headers }: Request, usual: Count): Count | false =>
  method === "GET" && headers.get("cookie")?.includes("sawhorse.session_token=") ? false : usual;

/** The options of Better Auth. There is one instance for http and one for https, because their cookies differ. */
function options(given: Ready, secure: boolean): BetterAuthOptions {
  const { machine, name, auth = {}, dev = false, secret, plugins } = given;
  const dialect = new PostgresDialect({ pool: poolOf(machine) });
  return {
    appName: name,
    logger: { level: "error" }, // it warns when APP_URL is missing, which is fine
    socialProviders: providersOf(auth, dev),
    session: { expiresIn: 60 * 60 * 24 * 30, freshAge: 0 }, // `FRESH_ONLY` in mine.ts asks for ten minutes instead
    rateLimit: { enabled: !dev, storage: "database", customRules: { "/**": unlessReading } },
    ...auth.more,
    secret: process.env["APP_SECRET"] ?? secret,
    ...(process.env["APP_URL"] && { baseURL: process.env["APP_URL"] }),
    database: { dialect, type: "postgres", schemaName: "people" },
    advanced: { cookiePrefix: "sawhorse", useSecureCookies: secure, disableOriginCheck: false },
    databaseHooks: hooksOf(machine, auth),
    hooks: {
      before: createAuthMiddleware(async ({ path, body }) => {
        if (path !== "/email-otp/send-verification-otp" || dev) return;
        const [is] = await machine.rows<{ many: number }>(COUNT_CODE, [body.email]);
        const message = "Too many codes for this address. Try again in an hour.";
        if (is!.many > 10) throw new APIError("TOO_MANY_REQUESTS", { message });
      }),
    },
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

/** Brings the tables up to date. Gives a function for the instance with or without https. */
async function setUp(asked: PeopleOptions): Promise<(secure: boolean) => Auth> {
  const client = await poolOf(asked.machine).connect();
  try {
    await client.query(`select pg_advisory_lock(7295); ${SETUP}`);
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
