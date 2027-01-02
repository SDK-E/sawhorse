import { getCurrentAdapter, type BetterAuthPlugin, type GenericEndpointContext } from "better-auth";
import {
  APIError,
  createAuthEndpoint,
  createAuthMiddleware,
  getSessionFromCtx,
  sessionMiddleware,
} from "better-auth/api";
import { z } from "sawhorse";

interface Login {
  id: string;
  providerId: string;
  organizationId: string;
  domain: string;
  domainVerified: boolean;
  /** The domain whose people come in by this login only. It doesn't count for a domain that was entered later. */
  requiredFor: string | null;
}
type Asked = Pick<GenericEndpointContext, "context">;
/** The database as the sign-in that is going on sees it. Beside it, this would wait for its end, and it for us. */
const rowsOf = async ({ context }: Asked) => getCurrentAdapter(context.adapter);
const domainOf = (email: string): string => email.toLowerCase().split("@")[1] ?? "";

async function rolesOf(asked: Asked, userId: string, organizationId: string) {
  const where = [
    { field: "userId", value: userId },
    { field: "organizationId", value: organizationId },
  ];
  const found = await (await rowsOf(asked)).findOne<{ role: string }>({ model: "member", where });
  return found?.role.split(",").map((one) => one.trim()) ?? [];
}

/** Whether this person may only come in by the login of their company. Its owners always may: else a login that broke would shut everybody out. */
async function isBound(asked: Asked, { id, email }: { id: string; email: string }) {
  const domain = domainOf(email);
  const where = [{ field: "requiredFor", value: domain }];
  const all = await (await rowsOf(asked)).findMany<Login>({ model: "ssoProvider", where });
  const theirs = all.find((one) => one.domainVerified && one.domain.toLowerCase() === domain);
  return Boolean(theirs) && !(await rolesOf(asked, id, theirs!.organizationId)).includes("owner");
}

/** Everybody at this domain signs in once more, but not the owners. */
async function endSessions(asked: Asked, domain: string): Promise<void> {
  const { adapter } = asked.context;
  const where = [{ field: "email", value: `@${domain}`, operator: "ends_with" }] as const;
  const people = await adapter.findMany<{ id: string; email: string }>({
    model: "user",
    where: [...where],
    limit: 1_000_000,
  });
  for (const one of people)
    if (await isBound(asked, one))
      await adapter.deleteMany({ model: "session", where: [{ field: "userId", value: one.id }] });
}

const refused = (message: string) =>
  new APIError("FORBIDDEN", { code: "COMPANY_LOGIN_ONLY", message });
const which = { providerId: z.string() };
/** The login, for whoever runs the organization it belongs to. */
async function mine(
  asked: Asked & { context: { session: { user: { id: string } } } },
  providerId: string,
) {
  const where = [{ field: "providerId", value: providerId }];
  const login = await asked.context.adapter.findOne<Login>({ model: "ssoProvider", where });
  const roles = login
    ? await rolesOf(asked, asked.context.session.user.id, login.organizationId)
    : [];
  if (login && roles.some((one) => one === "owner" || one === "admin")) return login;
  throw new APIError("FORBIDDEN", {
    message: "An owner or an admin of your organization looks after this.",
  });
}

/** A company may ask that its people come in by its own login and no other way: no code by mail, no passkey, no account elsewhere. */
export const required: BetterAuthPlugin = {
  id: "company-login-required",
  schema: {
    ssoProvider: { fields: { requiredFor: { type: "string", required: false, input: false } } },
  },
  init: () => ({
    options: {
      databaseHooks: {
        session: {
          create: {
            // All ways to sign in end here, so none can be forgotten. An admin of the project who looks as somebody else isn't signing in.
            before: async ({ userId, impersonatedBy }, asked) => {
              if (!asked || impersonatedBy || asked.path.startsWith("/sso/")) return;
              const user = await asked.context.internalAdapter.findUserById(userId);
              if (user && (await isBound(asked, user)))
                throw refused("Your company wants you to sign in with its own login.");
            },
          },
        },
      },
    },
  }),
  hooks: {
    before: [
      {
        matcher: ({ path = "" }) => /change-email/.test(path),
        handler: createAuthMiddleware(async (asked) => {
          const { user } = (await getSessionFromCtx(asked)) ?? {};
          if (user && (await isBound(asked, user)))
            throw refused("Your address belongs to your company, and its login goes by it.");
        }),
      },
    ],
  },
  endpoints: {
    isLoginRequired: createAuthEndpoint(
      "/sso/required",
      { method: "GET", query: z.object(which), use: [sessionMiddleware] },
      async (asked) => {
        const { requiredFor, domain } = await mine(asked, asked.query.providerId);
        return asked.json({ required: requiredFor === domain.toLowerCase() });
      },
    ),
    requireLogin: createAuthEndpoint(
      "/sso/require",
      {
        method: "POST",
        body: z.object({ ...which, required: z.boolean() }),
        use: [sessionMiddleware],
      },
      async (asked) => {
        const { providerId, required: isOn } = asked.body;
        const { id, domain, domainVerified } = await mine(asked, providerId);
        if (isOn && !domainVerified)
          throw new APIError("BAD_REQUEST", { message: "Show first that the domain is yours." });
        const requiredFor = isOn ? domain.toLowerCase() : null;
        await asked.context.adapter.update({
          model: "ssoProvider",
          where: [{ field: "id", value: id }],
          update: { requiredFor },
        });
        if (requiredFor) await endSessions(asked, requiredFor);
        return asked.json({ required: isOn });
      },
    ),
  },
};
