import { createHash } from "node:crypto";
import {
  computeDiscoveryUrl,
  fetchDiscoveryDocument,
  selectTokenEndpointAuthMethod,
  sso,
  validateDiscoveryDocument,
  type SSOOptions,
} from "@better-auth/sso";
import type { BetterAuthPlugin, HookEndpointContext } from "better-auth";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { required } from "./required.ts";

type Resolve = NonNullable<SSOOptions["resolveUser"]>;

/**
 * A company speaks for the addresses of its own domain and for no others. Else its login could make an account in somebody else's
 * name and wait for them to use it.
 */
const onlyTheirOwn: Resolve = async ({ providerUser, providerReference }, { database }) => {
  const { source } = providerReference;
  const found =
    source.type === "persisted" &&
    (await database.findOne<{ domain: string }>({
      model: "ssoProvider",
      where: [{ field: "id", value: source.recordId }],
    }));
  const theirs = providerUser.email.split("@")[1];
  if (found && theirs === found.domain.toLowerCase()) return { action: "continue" };
  const message = "This address doesn't belong to the company whose login was used.";
  return { action: "reject", code: "NOT_THEIR_ADDRESS", message };
};

const COOKIE = "company-login";
const markOf = (state: string): string => createHash("sha256").update(state).digest("base64url");
const isAnswer = ({ path = "" }: HookEndpointContext): boolean =>
  path.startsWith("/sso/saml2/sp/acs");

/**
 * The browser that asked is the one that brings the answer. Without this somebody could send an answer of their own to another
 * person, who would then be at work in the wrong account. An answer comes from another site, which needs `sameSite: "none"`.
 */
const sameBrowser: BetterAuthPlugin = {
  id: "company-login",
  hooks: {
    after: [
      {
        matcher: ({ path }) => path === "/sign-in/sso",
        handler: createAuthMiddleware(async (asked) => {
          const { url } = (asked.context.returned ?? {}) as { url?: string };
          const state = url && new URL(url).searchParams.get("RelayState");
          if (!state) return;
          const how = { httpOnly: true, secure: true, sameSite: "none", path: "/" } as const;
          asked.setCookie(COOKIE, markOf(state), { ...how, maxAge: 300 });
        }),
      },
    ],
    before: [
      {
        matcher: isAnswer,
        handler: createAuthMiddleware(async (asked) => {
          const { RelayState = "" } = { ...asked.query, ...asked.body } as { RelayState?: string };
          if (asked.getCookie(COOKIE) === markOf(RelayState)) return;
          const message = "This browser didn't ask for it. Begin again at the sign-in page.";
          throw new APIError("FORBIDDEN", { code: "ANOTHER_BROWSER", message });
        }),
      },
    ],
  },
};

interface Given {
  issuer?: string;
  oidcConfig?: object;
}
/**
 * Asks a login with OpenID Connect where it answers. Only over https and only at public addresses: else a stranger could have
 * the server look around in its own network. Without this, every company's login would have to be named in `trustedOrigins`.
 */
const askTheirLogin: BetterAuthPlugin = {
  id: "company-login-openid",
  hooks: {
    before: [
      {
        matcher: ({ path }) => path === "/sso/register",
        handler: createAuthMiddleware(async (asked) => {
          const { issuer = "", oidcConfig } = (asked.body ?? {}) as Given;
          if (!oidcConfig || !(await getSessionFromCtx(asked))) return;
          const theirs = await placesOf(issuer).catch(() => {
            const message =
              "No login answers at this address. Copy it once more, or try it again later.";
            throw new APIError("BAD_REQUEST", { code: "NO_LOGIN_THERE", message });
          });
          return { context: { body: { ...asked.body, oidcConfig: { ...oidcConfig, ...theirs } } } };
        }),
      },
    ],
  },
};
async function placesOf(issuer: string) {
  if (!issuer.startsWith("https://")) throw new Error("https");
  const said = await fetchDiscoveryDocument(computeDiscoveryUrl(issuer));
  validateDiscoveryDocument(said, issuer);
  const places = {
    authorizationEndpoint: said.authorization_endpoint,
    tokenEndpoint: said.token_endpoint,
    jwksEndpoint: said.jwks_uri,
    ...(said.userinfo_endpoint && { userInfoEndpoint: said.userinfo_endpoint }),
  };
  for (const one of Object.values(places))
    if (!one.startsWith("https://")) throw new Error(`${one} has to begin with https://`);
  return {
    ...places,
    tokenEndpointAuthentication: selectTokenEndpointAuthMethod(said),
    skipDiscovery: true,
  };
}

/** SAML and OpenID Connect, as strict as they can be: a proven domain, one answer for each question, used once, and no old ways to sign. */
export const plugins = (): BetterAuthPlugin[] => [
  sso({
    domainVerification: { enabled: true, tokenPrefix: "sawhorse" },
    resolveUser: onlyTheirOwn,
    organizationProvisioning: { defaultRole: "member" },
    saml: { requireTimestamps: true, algorithms: { onDeprecated: "reject" } },
  }) as BetterAuthPlugin,
  sameBrowser,
  askTheirLogin,
  required,
];
